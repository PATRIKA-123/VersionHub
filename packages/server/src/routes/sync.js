import express from "express";
import fs from "node:fs";
import path from "node:path";
import { prisma } from "../lib/prisma.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { requireRepoAccess } from "../middleware/repoAccess.js";
import {
  getExistingRepoDir,
  isValidBranchName,
  isValidHash,
  readBranchCommit,
  readCommitHistoryFromDisk,
  readCommitObject,
  readStoredObject,
  readTreeMap,
  resolveSafeRepoPath,
  runRepoIntegrityCheck,
  writeBranchCommit,
  writeStoredObjectRaw,
} from "../lib/storage.js";
import {
  getGitBlob,
  getGitRepoPath,
  getGitTree,
  hasGitRepo,
  isValidGitHash,
  runGitFsck,
} from "../lib/git.js";
import { emitRepoEvent } from "../lib/realtime.js";

const router = express.Router();

// POST /api/repos/:owner/:repo/push — custom vh CLI push (preserved for hybrid engine)
router.post("/:owner/:repo/push", requireAuth, requireRepoAccess("WRITE"), async (req, res) => {
  try {
    const { branch, commitHash, objects } = req.body;

    if (!isValidBranchName(branch)) {
      return res.status(400).json({ error: "Invalid or missing branch name" });
    }
    if (!isValidHash(commitHash)) {
      return res.status(400).json({ error: "Invalid or missing commitHash" });
    }
    if (!Array.isArray(objects)) {
      return res.status(400).json({ error: "objects must be an array" });
    }

    const ns = req.repo.org?.slug || req.repo.owner.username;
    const repoDir =
      getExistingRepoDir(ns, req.repo.slug) ||
      resolveSafeRepoPath(ns, req.repo.slug);
    if (!repoDir) {
      return res.status(400).json({ error: "Invalid repository path" });
    }

    for (const obj of objects) {
      if (!obj || !isValidHash(obj.hash) || typeof obj.data !== "string") {
        return res.status(400).json({ error: "Invalid object entry in push payload" });
      }
      const buffer = Buffer.from(obj.data, "base64");
      try {
        writeStoredObjectRaw(repoDir, obj.hash, buffer);
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }
    }

    if (!readCommitObject(repoDir, commitHash)) {
      return res.status(400).json({ error: "Pushed commit object is missing or invalid" });
    }

    const cleanBranch = branch.trim();
    writeBranchCommit(repoDir, cleanBranch, commitHash);

    await prisma.branch.upsert({
      where: { repoId_name: { repoId: req.repo.id, name: cleanBranch } },
      update: { commitHash },
      create: { repoId: req.repo.id, name: cleanBranch, commitHash },
    });

    const history = readCommitHistoryFromDisk(repoDir, commitHash);
    if (history.length > 0) {
      await prisma.commit.createMany({
        data: history.map((c) => ({
          repoId: req.repo.id,
          authorId: req.user.id,
          hash: c.hash,
          parent: c.parent || null,
          branch: cleanBranch,
          message: c.message || "Commit",
          createdAt: c.timestamp ? new Date(c.timestamp) : new Date(),
        })),
        skipDuplicates: true,
      });
    }

    emitRepoEvent(ns, req.repo.slug, "repo:push", {
      repoId: req.repo.id,
      owner: ns,
      repo: req.repo.slug,
      actor: req.user.username,
      branch: cleanBranch,
      commitHash,
      pushedAt: new Date().toISOString(),
    });

    return res.json({
      message: `Pushed ${cleanBranch} (${commitHash.slice(0, 8)})`,
      branch: cleanBranch,
      commitHash,
      syncedCommits: history.length,
    });
  } catch (err) {
    console.error("Push error:", err);
    return res.status(500).json({ error: "Failed to push objects" });
  }
});

// GET /api/repos/:owner/:repo/pull/:branch — custom vh CLI pull
router.get(
  "/:owner/:repo/pull/:branch",
  optionalAuth,
  requireRepoAccess("READ"),
  (req, res) => {
    try {
      const { branch } = req.params;
      if (!isValidBranchName(branch)) {
        return res.status(400).json({ error: "Invalid branch name" });
      }

      const ns = req.repo.org?.slug || req.repo.owner.username;
      const repoDir = getExistingRepoDir(ns, req.repo.slug);
      const commitHash = repoDir ? readBranchCommit(repoDir, branch) : null;
      if (!commitHash) {
        return res.status(404).json({ error: `Branch '${branch}' not found` });
      }

      const objectsDir = path.join(repoDir, "objects");
      const objects = [];
      if (fs.existsSync(objectsDir)) {
        for (const prefix of fs.readdirSync(objectsDir)) {
          const pDir = path.join(objectsDir, prefix);
          if (!fs.statSync(pDir).isDirectory()) continue;
          for (const rest of fs.readdirSync(pDir)) {
            const hash = prefix + rest;
            if (!isValidHash(hash)) continue;
            const data = fs.readFileSync(path.join(pDir, rest)).toString("base64");
            objects.push({ hash, data });
          }
        }
      }

      return res.json({ branch, commitHash, objects });
    } catch (err) {
      console.error("Pull error:", err);
      return res.status(500).json({ error: "Failed to pull objects" });
    }
  }
);

// GET /api/repos/:owner/:repo/tree/:branch — Git bare repo first, vh fallback
router.get(
  "/:owner/:repo/tree/:branch",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const { branch } = req.params;
      if (!isValidBranchName(branch)) {
        return res.status(400).json({ error: "Invalid branch name" });
      }

      const ownerUsername = req.repo.org?.slug || req.repo.owner.username;
      const slug = req.repo.slug;

      if (hasGitRepo(ownerUsername, slug)) {
        const tree = await getGitTree(getGitRepoPath(ownerUsername, slug), branch);
        if (tree) return res.json(tree);
      }

      const repoDir = getExistingRepoDir(ownerUsername, slug);
      const commitHash = repoDir ? readBranchCommit(repoDir, branch) : null;
      if (!commitHash) {
        return res.status(404).json({ error: `Branch '${branch}' not found` });
      }

      const commitData = readCommitObject(repoDir, commitHash);
      if (!commitData) {
        return res.status(404).json({ error: "Commit object missing" });
      }

      const treeMap = readTreeMap(repoDir, commitData.tree);
      const files = Object.entries(treeMap)
        .map(([filePath, hash]) => {
          const blob = readStoredObject(repoDir, hash);
          return {
            name: path.basename(filePath),
            path: filePath,
            type: "blob",
            hash,
            size: blob?.size ?? 0,
          };
        })
        .sort((a, b) => a.path.localeCompare(b.path));

      return res.json({
        branch,
        commitHash,
        treeHash: commitData.tree,
        entries: files,
        files,
      });
    } catch (err) {
      console.error("Tree error:", err);
      return res.status(500).json({ error: "Failed to read file tree" });
    }
  }
);

// GET /api/repos/:owner/:repo/blob/:hash — supports Git SHA-1 (40) & vh SHA-256 (64)
router.get(
  "/:owner/:repo/blob/:hash",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const { hash } = req.params;
      if (!isValidGitHash(hash)) {
        return res.status(400).json({ error: "Invalid object hash" });
      }

      const ownerUsername = req.repo.org?.slug || req.repo.owner.username;
      const slug = req.repo.slug;

      if (hasGitRepo(ownerUsername, slug)) {
        const blob = await getGitBlob(getGitRepoPath(ownerUsername, slug), hash);
        if (blob) return res.json(blob);
      }

      if (isValidHash(hash)) {
        const repoDir = getExistingRepoDir(ownerUsername, slug);
        const obj = repoDir ? readStoredObject(repoDir, hash) : null;
        if (obj) {
          return res.json({
            hash,
            type: obj.type,
            size: obj.size,
            content: obj.content.toString("utf8"),
          });
        }
      }

      return res.status(404).json({ error: "Blob not found" });
    } catch (err) {
      console.error("Blob error:", err);
      return res.status(500).json({ error: "Failed to read blob content" });
    }
  }
);

// GET /api/repos/:owner/:repo/integrity — git fsck or vh SHA-256 check
router.get(
  "/:owner/:repo/integrity",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const ownerUsername = req.repo.org?.slug || req.repo.owner.username;
      const slug = req.repo.slug;

      if (hasGitRepo(ownerUsername, slug)) {
        const result = await runGitFsck(getGitRepoPath(ownerUsername, slug));
        if (result.objectCount > 0 || !fs.existsSync(getExistingRepoDir(ownerUsername, slug) || "")) {
          return res.json(result);
        }
      }

      const repoDir = getExistingRepoDir(ownerUsername, slug);
      if (!repoDir || !fs.existsSync(repoDir)) {
        return res.json({
          ok: true,
          engine: "git",
          checkedAt: new Date().toISOString(),
          objectCount: 0,
          verifiedCount: 0,
          branchCount: 0,
          issues: [],
        });
      }
      return res.json({ engine: "vh", ...runRepoIntegrityCheck(repoDir) });
    } catch (err) {
      console.error("Integrity check error:", err);
      return res.status(500).json({ error: "Failed to run integrity check" });
    }
  }
);

export default router;
