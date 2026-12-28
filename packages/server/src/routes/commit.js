import express from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRepoAccess } from "../middleware/repoAccess.js";

const router = express.Router();

// GET /api/repos/:owner/:repo/commits — list commits for a repo (optional ?branch=main)
router.get("/:owner/:repo/commits", requireAuth, requireRepoAccess("READ"), async (req, res) => {
  try {
    const branch = req.query.branch?.trim();
    const where = { repoId: req.repo.id };
    if (branch) where.branch = branch;

    const commits = await prisma.commit.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        author: { select: { username: true, displayName: true, avatarUrl: true } },
      },
    });

    return res.json({ commits });
  } catch (err) {
    console.error("List commits error:", err);
    return res.status(500).json({ error: "Failed to load commits" });
  }
});

// GET /api/repos/:owner/:repo/commits/:hash — single commit details for CommitPage
router.get("/:owner/:repo/commits/:hash", requireAuth, requireRepoAccess("READ"), async (req, res) => {
  try {
    const commit = await prisma.commit.findFirst({
      where: {
        repoId: req.repo.id,
        hash: req.params.hash,
      },
      include: {
        author: { select: { username: true, displayName: true, avatarUrl: true } },
      },
    });

    if (!commit) {
      return res.status(404).json({ error: "Commit not found" });
    }

    return res.json({ commit });
  } catch (err) {
    console.error("Get commit error:", err);
    return res.status(500).json({ error: "Failed to load commit" });
  }
});

// GET /api/users/:username/contributions — daily commit counts for ContributionGraph
router.get("/users/:username/contributions", async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { username: req.params.username.toLowerCase() },
      select: { id: true },
    });

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const oneYearAgo = new Date();
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

    const commits = await prisma.commit.findMany({
      where: {
        authorId: user.id,
        createdAt: { gte: oneYearAgo },
      },
      select: { createdAt: true },
    });

    const countsByDate = {};
    for (const c of commits) {
      const dateKey = c.createdAt.toISOString().slice(0, 10); // YYYY-MM-DD
      countsByDate[dateKey] = (countsByDate[dateKey] || 0) + 1;
    }

    return res.json({
      total: commits.length,
      contributions: countsByDate,
    });
  } catch (err) {
    console.error("Contributions error:", err);
    return res.status(500).json({ error: "Failed to load contributions" });
  }
});

export default router;
