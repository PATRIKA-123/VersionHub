import express from "express";
import { prisma } from "../lib/prisma.js";
import { publicProfileSelect } from "../lib/config.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { requireRepoAccess } from "../middleware/repoAccess.js";
import {
  diffTrees,
  getExistingRepoDir,
  isValidBranchName,
  isValidHash,
  readBranchCommit,
  readCommitHistoryFromDisk,
  readCommitObject,
} from "../lib/storage.js";
import {
  getGitCommitDetails,
  getGitCommits,
  getGitRepoPath,
  hasGitRepo,
  isValidGitHash,
} from "../lib/git.js";

const router = express.Router();

// GET /api/repos/:owner/:repo/commits?branch=main — Git first, vh fallback, DB fallback
router.get(
  "/repos/:owner/:repo/commits",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const branch = req.query.branch?.trim() || req.repo.defaultBranch || "main";
      if (!isValidBranchName(branch)) {
        return res.status(400).json({ error: "Invalid branch name" });
      }

      const ownerUsername = req.repo.org?.slug || req.repo.owner.username;
      const slug = req.repo.slug;

      if (hasGitRepo(ownerUsername, slug)) {
        const gitCommits = await getGitCommits(
          getGitRepoPath(ownerUsername, slug),
          `refs/heads/${branch}`,
          100
        );
        if (gitCommits.length > 0) {
          return res.json({ branch, commits: gitCommits.map((c) => ({ ...c, branch })) });
        }
      }

      const repoDir = getExistingRepoDir(ownerUsername, slug);
      const diskHead = repoDir ? readBranchCommit(repoDir, branch) : null;

      if (repoDir && diskHead) {
        const diskCommits = readCommitHistoryFromDisk(repoDir, diskHead);
        const hashes = diskCommits.map((c) => c.hash);
        const dbMatches = await prisma.commit.findMany({
          where: { repoId: req.repo.id, hash: { in: hashes } },
          include: { author: { select: publicProfileSelect } },
        });
        const byHash = new Map(dbMatches.map((c) => [c.hash, c]));

        const commits = diskCommits.map((dc) => {
          const db = byHash.get(dc.hash);
          return {
            hash: dc.hash,
            parent: dc.parent || null,
            tree: dc.tree || null,
            branch,
            message: dc.message || db?.message || "Commit",
            author: db?.author || { username: dc.author || ownerUsername },
            timestamp: dc.timestamp || db?.createdAt?.toISOString() || null,
            createdAt: db?.createdAt?.toISOString() || dc.timestamp || null,
            verified: true,
          };
        });
        return res.json({ branch, commits });
      }

      const dbCommits = await prisma.commit.findMany({
        where: { repoId: req.repo.id, branch },
        orderBy: { createdAt: "desc" },
        include: { author: { select: publicProfileSelect } },
      });

      return res.json({ branch, commits: dbCommits });
    } catch (err) {
      console.error("List commits error:", err);
      return res.status(500).json({ error: "Failed to load commits" });
    }
  }
);

// GET /api/repos/:owner/:repo/commit/:hash — single commit details + real diff
router.get(
  "/repos/:owner/:repo/commit/:hash",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const { hash } = req.params;
      if (!isValidGitHash(hash)) {
        return res.status(400).json({ error: "Invalid commit hash" });
      }

      const ownerUsername = req.repo.org?.slug || req.repo.owner.username;
      const slug = req.repo.slug;

      const existingComments = await prisma.commitComment.findMany({
        where: { repoId: req.repo.id, commitHash: { startsWith: hash.slice(0, 12) } },
        orderBy: { createdAt: "asc" },
        include: { author: { select: publicProfileSelect } },
      });

      if (hasGitRepo(ownerUsername, slug)) {
        const details = await getGitCommitDetails(getGitRepoPath(ownerUsername, slug), hash);
        if (details) {
          return res.json({
            commit: { ...details.commit, branch: req.repo.defaultBranch || "main" },
            changedFiles: details.changedFiles,
            comments: existingComments,
          });
        }
      }

      const repoDir = getExistingRepoDir(ownerUsername, slug);
      const [dbCommit, diskCommit] = await Promise.all([
        prisma.commit.findFirst({
          where: { repoId: req.repo.id, hash },
          include: { author: { select: publicProfileSelect } },
        }),
        Promise.resolve(
          isValidHash(hash) && repoDir ? readCommitObject(repoDir, hash) : null
        ),
      ]);

      if (!dbCommit && !diskCommit) {
        return res.status(404).json({ error: "Commit not found" });
      }

      let changedFiles = [];
      let stats = { files: 0, additions: 0, deletions: 0 };
      if (repoDir && diskCommit?.tree) {
        const parentObj = diskCommit.parent
          ? readCommitObject(repoDir, diskCommit.parent)
          : null;
        const diff = diffTrees(repoDir, parentObj?.tree || null, diskCommit.tree);
        changedFiles = diff.changedFiles;
        stats = diff.stats;
      }

      return res.json({
        commit: {
          hash,
          parent: diskCommit?.parent ?? dbCommit?.parent ?? null,
          branch: dbCommit?.branch ?? req.repo.defaultBranch ?? "main",
          message: diskCommit?.message ?? dbCommit?.message ?? "Commit",
          author: dbCommit?.author ?? {
            username: diskCommit?.author || ownerUsername,
          },
          createdAt: dbCommit?.createdAt?.toISOString() ?? diskCommit?.timestamp ?? null,
          timestamp: diskCommit?.timestamp ?? dbCommit?.createdAt?.toISOString() ?? null,
          verified: Boolean(diskCommit),
          stats,
        },
        changedFiles,
        comments: existingComments,
      });
    } catch (err) {
      console.error("Get commit error:", err);
      return res.status(500).json({ error: "Failed to load commit" });
    }
  }
);

// POST /api/repos/:owner/:repo/commit/:hash/comments — persisted line comment on a commit
router.post(
  "/repos/:owner/:repo/commit/:hash/comments",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const { hash } = req.params;
      if (!isValidGitHash(hash)) {
        return res.status(400).json({ error: "Invalid commit hash" });
      }
      const filePath = String(req.body.filePath || "").trim();
      const text = String(req.body.text ?? req.body.body ?? "").trim();
      const lineNumber =
        req.body.lineNumber !== undefined && req.body.lineNumber !== null
          ? Number.parseInt(req.body.lineNumber, 10) || null
          : null;
      if (!filePath || !text) {
        return res.status(400).json({ error: "filePath and text are required" });
      }

      const comment = await prisma.commitComment.create({
        data: {
          repoId: req.repo.id,
          commitHash: hash,
          authorId: req.user.id,
          filePath,
          lineNumber,
          text,
        },
        include: { author: { select: publicProfileSelect } },
      });
      return res.status(201).json({ comment });
    } catch (err) {
      console.error("Commit comment error:", err);
      return res.status(500).json({ error: "Failed to add commit comment" });
    }
  }
);

// GET /api/users/:username/contributions
router.get("/users/:username/contributions", optionalAuth, async (req, res) => {
  try {
    const targetUsername = req.params.username.toLowerCase();
    const user = await prisma.user.findUnique({
      where: { username: targetUsername },
      select: publicProfileSelect,
    });

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const isSelf = Boolean(req.user && req.user.id === user.id);
    const oneYearAgo = new Date();
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

    const commits = await prisma.commit.findMany({
      where: {
        authorId: user.id,
        createdAt: { gte: oneYearAgo },
        ...(isSelf ? {} : { repo: { isPublic: true } }),
      },
      select: { createdAt: true },
    });

    const countsByDate = {};
    for (const c of commits) {
      const dateKey = c.createdAt.toISOString().slice(0, 10);
      countsByDate[dateKey] = (countsByDate[dateKey] || 0) + 1;
    }

    return res.json({
      user,
      total: commits.length,
      contributions: countsByDate,
    });
  } catch (err) {
    console.error("Contributions error:", err);
    return res.status(500).json({ error: "Failed to load contributions" });
  }
});

// GET /api/users/:username/repos
router.get("/users/:username/repos", optionalAuth, async (req, res) => {
  try {
    const targetUsername = req.params.username.toLowerCase();
    const user = await prisma.user.findUnique({
      where: { username: targetUsername },
      select: { id: true },
    });

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const isSelf = Boolean(req.user && req.user.id === user.id);
    const repos = await prisma.repository.findMany({
      where: isSelf
        ? {
            OR: [
              { ownerId: user.id },
              { collaborators: { some: { userId: user.id } } },
            ],
          }
        : { ownerId: user.id, isPublic: true },
      orderBy: { createdAt: "desc" },
      include: {
        owner: { select: publicProfileSelect },
        org: { select: { id: true, name: true, slug: true } },
        forkedFrom: {
          select: {
            id: true,
            name: true,
            slug: true,
            owner: { select: { username: true } },
          },
        },
        _count: { select: { forks: true, reviews: true } },
      },
    });

    return res.json({ repos });
  } catch (err) {
    console.error("User repos error:", err);
    return res.status(500).json({ error: "Failed to load user repositories" });
  }
});

export default router;
