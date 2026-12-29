import express from "express";
import fs from "node:fs";
import { prisma } from "../lib/prisma.js";
import { publicProfileSelect } from "../lib/config.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { requireRepoAccess } from "../middleware/repoAccess.js";
import {
  getExistingRepoDir,
  isValidBranchName,
  listDiskBranches,
  readBranchCommit,
  resolveSafeRepoPath,
  writeBranchCommit,
} from "../lib/storage.js";
import {
  createGitArchiveStream,
  createGitBranch,
  ensureBareGitRepo,
  forkBareGitRepo,
  getGitRepoPath,
  hasGitRepo,
  listGitBranches,
  setGitHeadBranch,
  syncGitRepoToDb,
} from "../lib/git.js";
import { emitRepoEvent } from "../lib/realtime.js";
import { buildAppUrl, sendEmail } from "../lib/mailer.js";
import { inviteCutoff } from "./invites.js";

const router = express.Router();

const repoInclude = {
  owner: { select: publicProfileSelect },
  org: { select: { id: true, name: true, slug: true, avatarUrl: true } },
  forkedFrom: {
    select: {
      id: true,
      name: true,
      slug: true,
      owner: { select: { id: true, username: true, displayName: true } },
      org: { select: { slug: true, name: true } },
    },
  },
  _count: {
    select: { forks: true, reviews: true, stars: true, watches: true },
  },
};

function toSlug(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// POST /api/repos — create repository + bare Git repo + default branch
router.post("/", requireAuth, async (req, res) => {
  try {
    const { name, description = "", isPublic = false, defaultBranch = "main" } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: "Repository name is required" });
    }

    const slug = toSlug(name);
    if (!slug) {
      return res.status(400).json({ error: "Invalid repository name" });
    }

    const branchName = String(defaultBranch).trim() || "main";
    if (!isValidBranchName(branchName)) {
      return res.status(400).json({ error: "Invalid default branch name" });
    }

    const repo = await prisma.repository.create({
      data: {
        name: String(name).trim(),
        slug,
        description: String(description || "").trim(),
        isPublic: Boolean(isPublic),
        defaultBranch: branchName,
        ownerId: req.user.id,
        branches: { create: { name: branchName } },
      },
      include: { ...repoInclude, branches: true },
    });

    try {
      await ensureBareGitRepo(req.user.username, slug, branchName);
    } catch (gitErr) {
      // Free the name again so the person can retry
      await prisma.repository.delete({ where: { id: repo.id } }).catch(() => {});
      throw gitErr;
    }

    return res.status(201).json({ repo });
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(409).json({ error: "You already have a repository with that name" });
    }
    console.error("Create repo error:", err);
    return res.status(500).json({ error: "Failed to create repository" });
  }
});

// GET /api/repos — list owned and collaborated repositories
router.get("/", requireAuth, async (req, res) => {
  try {
    const repos = await prisma.repository.findMany({
      where: {
        OR: [
          { ownerId: req.user.id },
          { collaborators: { some: { userId: req.user.id } } },
          { org: { members: { some: { userId: req.user.id } } } },
        ],
      },
      orderBy: { createdAt: "desc" },
      include: repoInclude,
    });

    return res.json({ repos });
  } catch (err) {
    console.error("List repos error:", err);
    return res.status(500).json({ error: "Failed to list repositories" });
  }
});

// GET /api/repos/:owner/:repo
router.get("/:owner/:repo", optionalAuth, requireRepoAccess("READ"), async (req, res) => {
  try {
    const [enriched, starRow, watchRow] = await Promise.all([
      prisma.repository.findUnique({ where: { id: req.repo.id }, include: repoInclude }),
      req.user
        ? prisma.repoStar.findUnique({ where: { repoId_userId: { repoId: req.repo.id, userId: req.user.id } } })
        : Promise.resolve(null),
      req.user
        ? prisma.repoWatch.findUnique({ where: { repoId_userId: { repoId: req.repo.id, userId: req.user.id } } })
        : Promise.resolve(null),
    ]);
    const ns = req.repo.org?.slug || req.repo.owner.username;
    const engine = hasGitRepo(ns, req.repo.slug) ? "git" : "vh";
    return res.json({
      repo: {
        ...enriched,
        engine,
        starredByMe: Boolean(starRow),
        watchMode: watchRow?.mode || "ignore",
      },
      role: req.repoRole,
    });
  } catch (err) {
    console.error("Get repo error:", err);
    return res.status(500).json({ error: "Failed to load repository" });
  }
});

// POST /api/repos/:owner/:repo/fork — copy a repository into your account
router.post("/:owner/:repo/fork", requireAuth, requireRepoAccess("READ"), async (req, res) => {
  let fork = null;
  try {
    const sourceRepo = req.repo;
    if (sourceRepo.ownerId === req.user.id) {
      return res.status(400).json({ error: "You already own this repository" });
    }

    // Like GitHub: forking again just opens the fork you already have
    const mine = await prisma.repository.findFirst({
      where: { ownerId: req.user.id, forkedFromId: sourceRepo.id },
      include: repoInclude,
    });
    if (mine) return res.json({ repo: mine, existing: true });

    // Pick a free name: repo, repo-1, repo-2 ...
    const baseName = String(req.body?.name || sourceRepo.name).trim();
    const baseSlug = toSlug(baseName) || sourceRepo.slug;
    let slug = baseSlug;
    for (let n = 1; await prisma.repository.findFirst({ where: { ownerId: req.user.id, slug } }); n++) {
      slug = `${baseSlug}-${n}`;
    }

    fork = await prisma.repository.create({
      data: {
        name: slug === baseSlug ? baseName : slug,
        slug,
        description: sourceRepo.description || "",
        isPublic: sourceRepo.isPublic,
        defaultBranch: sourceRepo.defaultBranch || "main",
        ownerId: req.user.id,
        forkedFromId: sourceRepo.id,
      },
      include: repoInclude,
    });

    const sourceNs = sourceRepo.org?.slug || sourceRepo.owner.username;
    await forkBareGitRepo(sourceNs, sourceRepo.slug, req.user.username, slug, fork.defaultBranch);

    const synced = await syncGitRepoToDb(prisma, fork, req.user.id);
    if (synced.branches.length === 0) {
      await prisma.branch.upsert({
        where: { repoId_name: { repoId: fork.id, name: fork.defaultBranch } },
        update: {},
        create: { repoId: fork.id, name: fork.defaultBranch },
      });
    }

    emitRepoEvent(sourceNs, sourceRepo.slug, "fork:created", {
      forkId: fork.id,
      owner: req.user.username,
      slug,
    });

    return res.status(201).json({ repo: fork });
  } catch (err) {
    console.error("Fork repo error:", err);
    // Don't leave a half-made fork behind
    if (fork) {
      await prisma.repository.delete({ where: { id: fork.id } }).catch(() => {});
    }
    return res.status(500).json({ error: "Failed to fork repository" });
  }
});

// GET /api/repos/:owner/:repo/forks — list forks of a repository
router.get("/:owner/:repo/forks", optionalAuth, requireRepoAccess("READ"), async (req, res) => {
  try {
    const forks = await prisma.repository.findMany({
      where: {
        forkedFromId: req.repo.id,
        OR: [
          { isPublic: true },
          ...(req.user
            ? [
                { ownerId: req.user.id },
                { collaborators: { some: { userId: req.user.id } } },
              ]
            : []),
        ],
      },
      orderBy: { createdAt: "desc" },
      include: repoInclude,
    });
    return res.json({ forks });
  } catch (err) {
    console.error("List forks error:", err);
    return res.status(500).json({ error: "Failed to list forks" });
  }
});

// GET /api/repos/:owner/:repo/archive/:branch?format=zip|tar.gz
router.get(
  "/:owner/:repo/archive/:branch",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const { branch } = req.params;
      if (!isValidBranchName(branch)) {
        return res.status(400).json({ error: "Invalid branch name" });
      }
      const ns = req.repo.org?.slug || req.repo.owner.username;
      if (!hasGitRepo(ns, req.repo.slug)) {
        return res.status(404).json({ error: "Archive download requires a Git repository push" });
      }

      const format = req.query.format === "tar.gz" ? "tar.gz" : "zip";
      const gitDir = getGitRepoPath(ns, req.repo.slug);
      const filename = `${req.repo.slug}-${branch.replace(/\//g, "-")}.${format}`;

      res.setHeader(
        "Content-Type",
        format === "zip" ? "application/zip" : "application/gzip"
      );
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

      const child = await createGitArchiveStream(gitDir, `refs/heads/${branch}`, format);
      child.stdout.pipe(res);
      child.stderr.on("data", (d) => console.error("Archive stderr:", d.toString()));
      child.on("close", (code) => {
        if (code !== 0 && !res.headersSent) {
          res.status(404).json({ error: "Branch not found" });
        }
      });
    } catch (err) {
      console.error("Archive error:", err);
      if (!res.headersSent) {
        return res.status(500).json({ error: "Failed to generate archive" });
      }
    }
  }
);

// PATCH /api/repos/:owner/:repo — update settings (owner/org admin)
router.patch("/:owner/:repo", requireAuth, requireRepoAccess("WRITE"), async (req, res) => {
  try {
    if (req.repoRole !== "OWNER") {
      return res.status(403).json({ error: "Only the repository owner can update settings" });
    }

    const { name, isPublic, defaultBranch, description } = req.body;
    const data = {};
    if (typeof name === "string" && name.trim()) {
      const slug = toSlug(name);
      if (!slug) {
        return res.status(400).json({ error: "Invalid repository name" });
      }
      data.name = name.trim();
      data.slug = slug;
    }
    if (typeof isPublic === "boolean") data.isPublic = isPublic;
    if (typeof description === "string") data.description = description.trim();
    if (typeof defaultBranch === "string" && defaultBranch.trim()) {
      if (!isValidBranchName(defaultBranch)) {
        return res.status(400).json({ error: "Invalid default branch name" });
      }
      data.defaultBranch = defaultBranch.trim();
    }

    const oldSlug = req.repo.slug;
    const ns = req.repo.org?.slug || req.repo.owner.username;

    const updated = await prisma.repository.update({
      where: { id: req.repo.id },
      data,
      include: repoInclude,
    });

    if (data.slug && data.slug !== oldSlug) {
      const oldGit = getGitRepoPath(ns, oldSlug);
      const newGit = getGitRepoPath(ns, data.slug);
      if (oldGit && newGit && fs.existsSync(oldGit) && !fs.existsSync(newGit)) {
        fs.renameSync(oldGit, newGit);
      }
      const oldDir = getExistingRepoDir(ns, oldSlug);
      const newDir = resolveSafeRepoPath(ns, data.slug);
      if (oldDir && newDir && fs.existsSync(oldDir) && !fs.existsSync(newDir)) {
        fs.renameSync(oldDir, newDir);
      }
    }

    if (data.defaultBranch && hasGitRepo(ns, updated.slug)) {
      await setGitHeadBranch(getGitRepoPath(ns, updated.slug), data.defaultBranch);
    }

    return res.json({ repo: updated });
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(409).json({ error: "You already have a repository with that name" });
    }
    console.error("Update repo error:", err);
    return res.status(500).json({ error: "Failed to update repository" });
  }
});

// DELETE /api/repos/:owner/:repo — delete repo & storage folders (owner/org admin)
router.delete("/:owner/:repo", requireAuth, requireRepoAccess("WRITE"), async (req, res) => {
  try {
    if (req.repoRole !== "OWNER") {
      return res.status(403).json({ error: "Only the repository owner can delete this repository" });
    }

    const ns = req.repo.org?.slug || req.repo.owner.username;
    const slug = req.repo.slug;

    await prisma.repository.delete({ where: { id: req.repo.id } });

    const candidates = [
      getGitRepoPath(ns, slug),
      getExistingRepoDir(ns, slug),
      resolveSafeRepoPath(ns, `${slug}.git`),
    ].filter(Boolean);

    for (const dir of candidates) {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    return res.json({ message: `Deleted ${ns}/${slug}` });
  } catch (err) {
    console.error("Delete repo error:", err);
    return res.status(500).json({ error: "Failed to delete repository" });
  }
});

// GET /api/repos/:owner/:repo/branches
router.get("/:owner/:repo/branches", optionalAuth, requireRepoAccess("READ"), async (req, res) => {
  try {
    const dbBranches = await prisma.branch.findMany({
      where: { repoId: req.repo.id },
      orderBy: { name: "asc" },
    });

    const ns = req.repo.org?.slug || req.repo.owner.username;
    const slug = req.repo.slug;
    const diskBranches = hasGitRepo(ns, slug)
      ? await listGitBranches(getGitRepoPath(ns, slug))
      : listDiskBranches(getExistingRepoDir(ns, slug) || "");

    const byName = new Map();
    for (const b of dbBranches) {
      byName.set(b.name, { name: b.name, commitHash: b.commitHash || null, updatedAt: b.updatedAt });
    }
    for (const d of diskBranches) {
      const existing = byName.get(d.name);
      if (!existing) {
        byName.set(d.name, { name: d.name, commitHash: d.commitHash || null, updatedAt: d.updatedAt || null });
      } else if (d.commitHash) {
        existing.commitHash = d.commitHash;
        if (d.updatedAt) existing.updatedAt = d.updatedAt;
      }
    }

    const branches = Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
    return res.json({ branches });
  } catch (err) {
    console.error("List branches error:", err);
    return res.status(500).json({ error: "Failed to list branches" });
  }
});

// POST /api/repos/:owner/:repo/branches
router.post("/:owner/:repo/branches", requireAuth, requireRepoAccess("WRITE"), async (req, res) => {
  try {
    const rawName = String(req.body.name || "").trim();
    if (!isValidBranchName(rawName)) {
      return res.status(400).json({ error: "Provide a valid branch name" });
    }

    const sourceBranch =
      String(req.body.fromBranch ?? req.body.from ?? "").trim() || req.repo.defaultBranch;

    const ns = req.repo.org?.slug || req.repo.owner.username;
    const slug = req.repo.slug;
    let baseCommitHash = null;

    if (hasGitRepo(ns, slug)) {
      const gitDir = getGitRepoPath(ns, slug);
      try {
        const created = await createGitBranch(gitDir, rawName, sourceBranch);
        baseCommitHash = created.commitHash;
      } catch {
        // Repo might be empty (no commits yet) — still allow DB branch record
      }
    }

    if (!baseCommitHash) {
      const repoDir = getExistingRepoDir(ns, slug);
      const baseDb = await prisma.branch.findFirst({
        where: { repoId: req.repo.id, name: sourceBranch },
      });
      baseCommitHash =
        baseDb?.commitHash || (repoDir ? readBranchCommit(repoDir, sourceBranch) : null);
      if (repoDir && baseCommitHash && !hasGitRepo(ns, slug)) {
        writeBranchCommit(repoDir, rawName, baseCommitHash);
      }
    }

    const branch = await prisma.branch.create({
      data: {
        repoId: req.repo.id,
        name: rawName,
        commitHash: baseCommitHash || null,
      },
    });

    emitRepoEvent(ns, slug, "branch:created", { branch });

    return res.status(201).json({ branch });
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(409).json({ error: "Branch already exists" });
    }
    console.error("Create branch error:", err);
    return res.status(500).json({ error: "Failed to create branch" });
  }
});

// Collaborators CRUD
router.get(
  "/:owner/:repo/collaborators",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const collaborators = await prisma.collaborator.findMany({
        where: { repoId: req.repo.id },
        include: {
          user: { select: { id: true, username: true, email: true, displayName: true, avatarUrl: true } },
        },
        orderBy: { createdAt: "asc" },
      });

      // The owner also sees invites that are still waiting
      let pending = [];
      if (req.repoRole === "OWNER") {
        const invites = await prisma.repoInvite.findMany({
          where: { repoId: req.repo.id, createdAt: { gt: inviteCutoff() } },
          include: { user: { select: { id: true, username: true, avatarUrl: true } } },
        });
        pending = invites.map((i) => ({ id: i.id, user: i.user, role: `PENDING ${i.role}` }));
      }

      return res.json({ collaborators: [...collaborators, ...pending] });
    } catch (err) {
      console.error("List collaborators error:", err);
      return res.status(500).json({ error: "Failed to list collaborators" });
    }
  }
);

router.post(
  "/:owner/:repo/collaborators",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repoRole !== "OWNER") {
        return res.status(403).json({ error: "Only the owner can manage collaborators" });
      }

      const username = String(req.body.username || "").trim().toLowerCase();
      const role = req.body.role || "READ";
      if (!username || !["READ", "WRITE"].includes(role)) {
        return res
          .status(400)
          .json({ error: "Provide a valid username and role (READ or WRITE)" });
      }

      // Accept a username or the email address the person signed up with
      const targetUser = username.includes("@")
        ? await prisma.user.findFirst({ where: { email: { equals: username, mode: "insensitive" } } })
        : await prisma.user.findUnique({ where: { username } });
      if (!targetUser) {
        return res.status(404).json({ error: `No VersionHub account found for '${username}'` });
      }
      if (targetUser.id === req.user.id) {
        return res.status(400).json({ error: "You are already the owner of this repository" });
      }

      const key = { repoId: req.repo.id, userId: targetUser.id };

      // Already a member: just change the role
      const existing = await prisma.collaborator.findUnique({ where: { repoId_userId: key } });
      if (existing) {
        const collaborator = await prisma.collaborator.update({
          where: { repoId_userId: key },
          data: { role },
        });
        return res.json({ collaborator, message: `Updated role for '${username}'` });
      }

      const invite = await prisma.repoInvite.upsert({
        where: { repoId_userId: key },
        update: { role, createdAt: new Date() },
        create: { ...key, role },
      });

      const link = buildAppUrl(`/invites/${invite.id}`);
      const repoName = `${req.params.owner}/${req.repo.name}`;
      let emailSent = false;
      try {
        const result = await sendEmail({
          to: targetUser.email,
          subject: `${req.user.username} invited you to ${repoName}`,
          text: `${req.user.username} invited you to collaborate on ${repoName} (${role}).\n\nOpen this link to accept or decline. It expires in 7 days:\n${link}`,
        });
        emailSent = result.sent;
      } catch (mailErr) {
        console.error("Invite email failed:", mailErr.message);
      }

      return res.status(201).json({
        message: emailSent
          ? `Invitation emailed to '${username}'`
          : `Invite saved for '${username}', but no email was sent`,
      });
    } catch (err) {
      console.error("Add collaborator error:", err);
      return res.status(500).json({ error: "Failed to add collaborator" });
    }
  }
);

router.delete(
  "/:owner/:repo/collaborators/:username",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repoRole !== "OWNER") {
        return res.status(403).json({ error: "Only the owner can remove collaborators" });
      }

      const username = req.params.username.trim().toLowerCase();
      const targetUser = await prisma.user.findUnique({ where: { username } });
      if (!targetUser) {
        return res.status(404).json({ error: "User not found" });
      }

      const where = { repoId: req.repo.id, userId: targetUser.id };
      const [members, invites] = await prisma.$transaction([
        prisma.collaborator.deleteMany({ where }),
        prisma.repoInvite.deleteMany({ where }),
      ]);
      if (members.count + invites.count === 0) {
        return res.status(404).json({ error: "Collaborator not found" });
      }

      return res.json({ message: `Removed collaborator '${username}'` });
    } catch (err) {
      if (err.code === "P2025") {
        return res.status(404).json({ error: "Collaborator not found" });
      }
      console.error("Remove collaborator error:", err);
      return res.status(500).json({ error: "Failed to remove collaborator" });
    }
  }
);

export default router;
