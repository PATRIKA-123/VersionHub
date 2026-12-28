import express from "express";
import fs from "node:fs";
import path from "node:path";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRepoAccess } from "../middleware/repoAccess.js";

const router = express.Router();
const STORAGE_ROOT = path.resolve(process.cwd(), "storage");

// Helper: slugify repo name safely
function toSlug(name) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Helper: reject unsafe branch names
function isValidBranchName(name) {
  if (!name || typeof name !== "string") return false;
  const trimmed = name.trim();
  if (!trimmed || trimmed.includes("..") || trimmed.startsWith("/") || trimmed.endsWith("/")) {
    return false;
  }
  return /^[a-zA-Z0-9._/-]+$/.test(trimmed);
}

// Helper: resolve repo path safely within STORAGE_ROOT
function resolveSafeRepoPath(owner, repo) {
  const target = path.resolve(STORAGE_ROOT, owner, repo);
  if (!target.startsWith(STORAGE_ROOT + path.sep)) {
    return null;
  }
  return target;
}

// Create a new repository (+ default branch)
router.post("/", requireAuth, async (req, res) => {
  try {
    const { name, description = "", isPublic = false, defaultBranch = "main" } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: "Repository name is required" });
    }

    const slug = toSlug(name);
    if (!slug) {
      return res.status(400).json({ error: "Invalid repository name" });
    }

    const branchName = defaultBranch.trim() || "main";
    if (!isValidBranchName(branchName)) {
      return res.status(400).json({ error: "Invalid default branch name" });
    }

    const repo = await prisma.repository.create({
      data: {
        name: name.trim(),
        slug,
        description: description.trim(),
        isPublic: Boolean(isPublic),
        defaultBranch: branchName,
        ownerId: req.user.id,
        branches: {
          create: { name: branchName },
        },
      },
      include: {
        owner: { select: { username: true } },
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

// List repositories owned by or shared with the logged-in user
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
        owner: { select: { username: true } },
      },
    });

    return res.json({ repos });
  } catch (err) {
    console.error("List repos error:", err);
    return res.status(500).json({ error: "Failed to list repositories" });
  }
});

// Get single repository metadata
router.get("/:owner/:repo", requireAuth, requireRepoAccess("READ"), async (req, res) => {
  return res.json({ repo: req.repo });
});

// Update repository name, visibility, description, or default branch (Owner only)
router.patch("/:owner/:repo", requireAuth, requireRepoAccess("WRITE"), async (req, res) => {
  try {
    if (req.repo.ownerId !== req.user.id) {
      return res.status(403).json({ error: "Only the repository owner can update settings" });
    }

    const { name, isPublic, defaultBranch, description } = req.body;
    const data = {};
    if (typeof name === "string" && name.trim()) {
      data.name = name.trim();
      data.slug = toSlug(name);
    }
    if (typeof isPublic === "boolean") data.isPublic = isPublic;
    if (typeof description === "string") data.description = description.trim();
    if (typeof defaultBranch === "string" && defaultBranch.trim()) {
      if (!isValidBranchName(defaultBranch)) {
        return res.status(400).json({ error: "Invalid default branch name" });
      }
      data.defaultBranch = defaultBranch.trim();
    }

    const updated = await prisma.repository.update({
      where: { id: req.repo.id },
      data,
      include: { owner: { select: { username: true } } },
    });

    return res.json({ repo: updated });
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(409).json({ error: "You already have a repository with that name" });
    }
    console.error("Update repo error:", err);
    return res.status(500).json({ error: "Failed to update repository" });
  }
});

// Delete repository & clean up storage folder (Owner only)
router.delete("/:owner/:repo", requireAuth, requireRepoAccess("WRITE"), async (req, res) => {
  try {
    if (req.repo.ownerId !== req.user.id) {
      return res.status(403).json({ error: "Only the repository owner can delete this repository" });
    }

    const { owner, repo } = req.params;
    await prisma.repository.delete({ where: { id: req.repo.id } });

    const candidates = [
      resolveSafeRepoPath(owner, repo),
      resolveSafeRepoPath(owner, `${repo}.git`),
    ].filter(Boolean);

    for (const dir of candidates) {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    return res.json({ message: `Deleted ${owner}/${repo}` });
  } catch (err) {
    console.error("Delete repo error:", err);
    return res.status(500).json({ error: "Failed to delete repository" });
  }
});

// --------------------------------------------------
// Branches Management
// --------------------------------------------------

// List branches
router.get("/:owner/:repo/branches", requireAuth, requireRepoAccess("READ"), async (req, res) => {
  try {
    const branches = await prisma.branch.findMany({
      where: { repoId: req.repo.id },
      orderBy: { name: "asc" },
    });

    return res.json({ branches });
  } catch (err) {
    console.error("List branches error:", err);
    return res.status(500).json({ error: "Failed to list branches" });
  }
});

// Create a branch (accepts `fromBranch` or `from`)
router.post("/:owner/:repo/branches", requireAuth, requireRepoAccess("WRITE"), async (req, res) => {
  try {
    const rawName = req.body.name?.trim();
    if (!isValidBranchName(rawName)) {
      return res.status(400).json({ error: "Provide a valid branch name" });
    }

    const sourceBranch =
      (req.body.fromBranch ?? req.body.from)?.trim() || req.repo.defaultBranch;

    const base = await prisma.branch.findFirst({
      where: {
        repoId: req.repo.id,
        name: sourceBranch,
      },
    });

    const branch = await prisma.branch.create({
      data: {
        repoId: req.repo.id,
        name: rawName,
        commitHash: base?.commitHash || null,
      },
    });

    return res.status(201).json({ branch });
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(409).json({ error: "Branch already exists" });
    }
    console.error("Create branch error:", err);
    return res.status(500).json({ error: "Failed to create branch" });
  }
});

// --------------------------------------------------
// Phase 1 Explorer (Commits, Tree, Blob)
// --------------------------------------------------

// GET /api/repos/:owner/:repo/commits/:branch
router.get(
  "/:owner/:repo/commits/:branch",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const { branch } = req.params;
      if (!isValidBranchName(branch)) {
        return res.status(400).json({ error: "Invalid branch name" });
      }
      // Wire your disk-based Git log reader here
      return res.json({ commits: [] });
    } catch (err) {
      console.error("List commits error:", err);
      return res.status(500).json({ error: "Failed to load commits" });
    }
  }
);

// GET /api/repos/:owner/:repo/tree/:branch
router.get(
  "/:owner/:repo/tree/:branch",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const { branch } = req.params;
      if (!isValidBranchName(branch)) {
        return res.status(400).json({ error: "Invalid branch name" });
      }
      // Wire your disk-based Git tree reader here -> { entries: [{ name, path, type, hash, size }] }
      return res.json({ entries: [] });
    } catch (err) {
      console.error("Load tree error:", err);
      return res.status(500).json({ error: "Failed to load repository tree" });
    }
  }
);

// GET /api/repos/:owner/:repo/blob/:hash
router.get(
  "/:owner/:repo/blob/:hash",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const { hash } = req.params;
      if (!/^[0-9a-f]{7,64}$/i.test(hash)) {
        return res.status(400).json({ error: "Invalid object hash" });
      }
      // Wire your disk-based Git blob reader here -> { content }
      return res.json({ content: "" });
    } catch (err) {
      console.error("Load blob error:", err);
      return res.status(500).json({ error: "Failed to load blob" });
    }
  }
);

// --------------------------------------------------
// Collaborators Management
// --------------------------------------------------

// List collaborators
router.get(
  "/:owner/:repo/collaborators",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const collaborators = await prisma.collaborator.findMany({
        where: { repoId: req.repo.id },
        include: {
          user: { select: { id: true, username: true, email: true } },
        },
      });

      return res.json({ collaborators });
    } catch (err) {
      console.error("List collaborators error:", err);
      return res.status(500).json({ error: "Failed to list collaborators" });
    }
  }
);

// Invite / add a collaborator by username (Owner only)
router.post(
  "/:owner/:repo/collaborators",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repo.ownerId !== req.user.id) {
        return res.status(403).json({ error: "Only the owner can manage collaborators" });
      }

      const { username, role = "READ" } = req.body;
      if (!username || !["READ", "WRITE"].includes(role)) {
        return res.status(400).json({ error: "Provide a valid username and role (READ or WRITE)" });
      }

      const targetUser = await prisma.user.findUnique({ where: { username: username.trim() } });
      if (!targetUser) {
        return res.status(404).json({ error: `User '${username}' not found` });
      }
      if (targetUser.id === req.user.id) {
        return res.status(400).json({ error: "You are already the owner of this repository" });
      }

      const collaborator = await prisma.collaborator.upsert({
        where: {
          repoId_userId: {
            repoId: req.repo.id,
            userId: targetUser.id,
          },
        },
        update: { role },
        create: {
          repoId: req.repo.id,
          userId: targetUser.id,
          role,
        },
        include: {
          user: { select: { id: true, username: true } },
        },
      });

      return res.status(201).json({ collaborator });
    } catch (err) {
      console.error("Add collaborator error:", err);
      return res.status(500).json({ error: "Failed to add collaborator" });
    }
  }
);

// Remove a collaborator (Owner only)
router.delete(
  "/:owner/:repo/collaborators/:username",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repo.ownerId !== req.user.id) {
        return res.status(403).json({ error: "Only the owner can remove collaborators" });
      }

      const targetUser = await prisma.user.findUnique({
        where: { username: req.params.username },
      });
      if (!targetUser) {
        return res.status(404).json({ error: "User not found" });
      }

      await prisma.collaborator.delete({
        where: {
          repoId_userId: {
            repoId: req.repo.id,
            userId: targetUser.id,
          },
        },
      });

      return res.json({ message: `Removed collaborator '${req.params.username}'` });
    } catch (err) {
      console.error("Remove collaborator error:", err);
      return res.status(500).json({ error: "Failed to remove collaborator" });
    }
  }
);

export default router;
