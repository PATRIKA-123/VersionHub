import express from "express";
import fs from "node:fs";
import { prisma } from "../lib/prisma.js";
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

const router = express.Router();

function toSlug(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// POST /api/repos — create repository + default branch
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
      include: {
        owner: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
        branches: true,
      },
    });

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
        ],
      },
      orderBy: { createdAt: "desc" },
      include: {
        owner: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
      },
    });

    return res.json({ repos });
  } catch (err) {
    console.error("List repos error:", err);
    return res.status(500).json({ error: "Failed to list repositories" });
  }
});

// GET /api/repos/:owner/:repo
router.get("/:owner/:repo", optionalAuth, requireRepoAccess("READ"), async (req, res) => {
  return res.json({ repo: req.repo, role: req.repoRole });
});

// PATCH /api/repos/:owner/:repo — update settings (owner only)
router.patch("/:owner/:repo", requireAuth, requireRepoAccess("WRITE"), async (req, res) => {
  try {
    if (req.repo.ownerId !== req.user.id) {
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
    const ownerUsername = req.repo.owner.username;

    const updated = await prisma.repository.update({
      where: { id: req.repo.id },
      data,
      include: {
        owner: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
      },
    });

    if (data.slug && data.slug !== oldSlug) {
      const oldDir = getExistingRepoDir(ownerUsername, oldSlug);
      const newDir = resolveSafeRepoPath(ownerUsername, data.slug);
      if (oldDir && newDir && fs.existsSync(oldDir) && !fs.existsSync(newDir)) {
        fs.renameSync(oldDir, newDir);
      }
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

// DELETE /api/repos/:owner/:repo — delete repo & storage directory (owner only)
router.delete("/:owner/:repo", requireAuth, requireRepoAccess("WRITE"), async (req, res) => {
  try {
    if (req.repo.ownerId !== req.user.id) {
      return res.status(403).json({ error: "Only the repository owner can delete this repository" });
    }

    const ownerUsername = req.repo.owner.username;
    const slug = req.repo.slug;

    await prisma.repository.delete({ where: { id: req.repo.id } });

    const candidates = [
      getExistingRepoDir(ownerUsername, slug),
      resolveSafeRepoPath(ownerUsername, `${slug}.git`),
    ].filter(Boolean);

    for (const dir of candidates) {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    return res.json({ message: `Deleted ${ownerUsername}/${slug}` });
  } catch (err) {
    console.error("Delete repo error:", err);
    return res.status(500).json({ error: "Failed to delete repository" });
  }
});

// GET /api/repos/:owner/:repo/branches — merged view of DB branches + disk refs
router.get("/:owner/:repo/branches", optionalAuth, requireRepoAccess("READ"), async (req, res) => {
  try {
    const dbBranches = await prisma.branch.findMany({
      where: { repoId: req.repo.id },
      orderBy: { name: "asc" },
    });

    const repoDir = getExistingRepoDir(req.repo.owner.username, req.repo.slug);
    const diskBranches = repoDir ? listDiskBranches(repoDir) : [];

    const byName = new Map();
    for (const b of dbBranches) {
      byName.set(b.name, { name: b.name, commitHash: b.commitHash || null, updatedAt: b.updatedAt });
    }
    for (const d of diskBranches) {
      const existing = byName.get(d.name);
      if (!existing) {
        byName.set(d.name, { name: d.name, commitHash: d.commitHash || null });
      } else if (d.commitHash) {
        existing.commitHash = d.commitHash;
      }
    }

    const branches = Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
    return res.json({ branches });
  } catch (err) {
    console.error("List branches error:", err);
    return res.status(500).json({ error: "Failed to list branches" });
  }
});

// POST /api/repos/:owner/:repo/branches — create branch in DB & mirror ref to disk
router.post("/:owner/:repo/branches", requireAuth, requireRepoAccess("WRITE"), async (req, res) => {
  try {
    const rawName = String(req.body.name || "").trim();
    if (!isValidBranchName(rawName)) {
      return res.status(400).json({ error: "Provide a valid branch name" });
    }

    const sourceBranch =
      String(req.body.fromBranch ?? req.body.from ?? "").trim() || req.repo.defaultBranch;

    const repoDir = getExistingRepoDir(req.repo.owner.username, req.repo.slug);
    const baseDb = await prisma.branch.findFirst({
      where: { repoId: req.repo.id, name: sourceBranch },
    });
    const baseCommitHash =
      baseDb?.commitHash || (repoDir ? readBranchCommit(repoDir, sourceBranch) : null);

    const branch = await prisma.branch.create({
      data: {
        repoId: req.repo.id,
        name: rawName,
        commitHash: baseCommitHash || null,
      },
    });

    if (repoDir && baseCommitHash) {
      writeBranchCommit(repoDir, rawName, baseCommitHash);
    }

    return res.status(201).json({ branch });
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(409).json({ error: "Branch already exists" });
    }
    console.error("Create branch error:", err);
    return res.status(500).json({ error: "Failed to create branch" });
  }
});

// GET /api/repos/:owner/:repo/collaborators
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

      return res.json({ collaborators });
    } catch (err) {
      console.error("List collaborators error:", err);
      return res.status(500).json({ error: "Failed to list collaborators" });
    }
  }
);

// POST /api/repos/:owner/:repo/collaborators (owner only)
router.post(
  "/:owner/:repo/collaborators",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repo.ownerId !== req.user.id) {
        return res.status(403).json({ error: "Only the owner can manage collaborators" });
      }

      const username = String(req.body.username || "").trim().toLowerCase();
      const role = req.body.role || "READ";
      if (!username || !["READ", "WRITE"].includes(role)) {
        return res
          .status(400)
          .json({ error: "Provide a valid username and role (READ or WRITE)" });
      }

      const targetUser = await prisma.user.findUnique({ where: { username } });
      if (!targetUser) {
        return res.status(404).json({ error: `User '${username}' not found` });
      }
      if (targetUser.id === req.user.id) {
        return res.status(400).json({ error: "You are already the owner of this repository" });
      }

      const collaborator = await prisma.collaborator.upsert({
        where: {
          repoId_userId: { repoId: req.repo.id, userId: targetUser.id },
        },
        update: { role },
        create: { repoId: req.repo.id, userId: targetUser.id, role },
        include: {
          user: { select: { id: true, username: true, email: true, displayName: true, avatarUrl: true } },
        },
      });

      return res.status(201).json({ collaborator });
    } catch (err) {
      console.error("Add collaborator error:", err);
      return res.status(500).json({ error: "Failed to add collaborator" });
    }
  }
);

// DELETE /api/repos/:owner/:repo/collaborators/:username (owner only)
router.delete(
  "/:owner/:repo/collaborators/:username",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repo.ownerId !== req.user.id) {
        return res.status(403).json({ error: "Only the owner can remove collaborators" });
      }

      const username = req.params.username.trim().toLowerCase();
      const targetUser = await prisma.user.findUnique({ where: { username } });
      if (!targetUser) {
        return res.status(404).json({ error: "User not found" });
      }

      await prisma.collaborator.delete({
        where: {
          repoId_userId: { repoId: req.repo.id, userId: targetUser.id },
        },
      });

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
