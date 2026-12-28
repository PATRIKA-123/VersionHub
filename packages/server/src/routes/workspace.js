import express from "express";
import { prisma } from "../lib/prisma.js";
import { publicProfileSelect } from "../lib/config.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";

const router = express.Router();

// GET /api/notifications
router.get("/notifications", requireAuth, async (req, res) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
    return res.json({ notifications });
  } catch (err) {
    console.error("List notifications error:", err);
    return res.status(500).json({ error: "Failed to load notifications" });
  }
});

// PATCH /api/notifications/read-all
router.patch("/notifications/read-all", requireAuth, async (req, res) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.user.id, unread: true },
      data: { unread: false },
    });
    return res.json({ ok: true });
  } catch (err) {
    console.error("Read all notifications error:", err);
    return res.status(500).json({ error: "Failed to mark notifications read" });
  }
});

// PATCH /api/notifications/:id/read
router.patch("/notifications/:id/read", requireAuth, async (req, res) => {
  try {
    const existing = await prisma.notification.findUnique({
      where: { id: req.params.id },
    });
    if (!existing || existing.userId !== req.user.id) {
      return res.status(404).json({ error: "Notification not found" });
    }
    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { unread: false },
    });
    return res.json({ notification: updated });
  } catch (err) {
    console.error("Read notification error:", err);
    return res.status(500).json({ error: "Failed to update notification" });
  }
});

// GET /api/explore — public repositories across VersionHub
router.get("/explore", optionalAuth, async (_req, res) => {
  try {
    const repos = await prisma.repository.findMany({
      where: { isPublic: true },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        owner: { select: publicProfileSelect },
        _count: {
          select: { commits: true, reviews: true, issues: true },
        },
      },
    });
    return res.json({ repos });
  } catch (err) {
    console.error("Explore error:", err);
    return res.status(500).json({ error: "Failed to load public repositories" });
  }
});

// GET /api/activity — recent real activity across user's accessible repositories
router.get("/activity", requireAuth, async (req, res) => {
  try {
    const repoFilter = {
      OR: [
        { ownerId: req.user.id },
        { collaborators: { some: { userId: req.user.id } } },
      ],
    };

    const [commits, reviews, issues] = await Promise.all([
      prisma.commit.findMany({
        where: { repo: repoFilter },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          repo: {
            select: {
              slug: true,
              owner: { select: { username: true } },
            },
          },
        },
      }),
      prisma.review.findMany({
        where: { repo: repoFilter },
        orderBy: { createdAt: "desc" },
        take: 8,
        include: {
          repo: {
            select: {
              slug: true,
              owner: { select: { username: true } },
            },
          },
        },
      }),
      prisma.issue.findMany({
        where: { repo: repoFilter },
        orderBy: { createdAt: "desc" },
        take: 8,
        include: {
          repo: {
            select: {
              slug: true,
              owner: { select: { username: true } },
            },
          },
        },
      }),
    ]);

    const feed = [
      ...commits.map((c) => ({
        id: `commit-${c.id}`,
        type: "commit",
        action: c.message,
        target: `${c.repo.owner.username}/${c.repo.slug}`,
        branch: c.branch,
        createdAt: c.createdAt,
        link: `/${c.repo.owner.username}/${c.repo.slug}/commit/${c.hash}`,
      })),
      ...reviews.map((r) => ({
        id: `review-${r.id}`,
        type: "review",
        action: `PR #${r.id}: ${r.title}`,
        target: `${r.repo.owner.username}/${r.repo.slug}`,
        branch: `${r.sourceBranch} -> ${r.targetBranch}`,
        createdAt: r.createdAt,
        link: `/${r.repo.owner.username}/${r.repo.slug}/reviews/${r.id}`,
      })),
      ...issues.map((i) => ({
        id: `issue-${i.id}`,
        type: "issue",
        action: `Issue #${i.id}: ${i.title}`,
        target: `${i.repo.owner.username}/${i.repo.slug}`,
        branch: i.status,
        createdAt: i.createdAt,
        link: `/${i.repo.owner.username}/${i.repo.slug}/issues`,
      })),
    ]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 15);

    return res.json({ activity: feed });
  } catch (err) {
    console.error("Activity feed error:", err);
    return res.status(500).json({ error: "Failed to load activity" });
  }
});

// GET /api/pulls — pull requests across user's accessible repositories
router.get("/pulls", requireAuth, async (req, res) => {
  try {
    const status = req.query.status?.trim().toUpperCase();
    const where = {
      repo: {
        OR: [
          { ownerId: req.user.id },
          { collaborators: { some: { userId: req.user.id } } },
        ],
      },
    };
    if (status && ["OPEN", "MERGED", "CLOSED"].includes(status)) {
      where.status = status;
    }

    const pulls = await prisma.review.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        author: { select: publicProfileSelect },
        repo: {
          select: {
            slug: true,
            name: true,
            owner: { select: { username: true } },
          },
        },
        _count: { select: { comments: true } },
      },
    });
    return res.json({ pulls });
  } catch (err) {
    console.error("Global pulls error:", err);
    return res.status(500).json({ error: "Failed to load pull requests" });
  }
});

// GET /api/issues — issues across user's accessible repositories
router.get("/issues", requireAuth, async (req, res) => {
  try {
    const status = req.query.status?.trim().toUpperCase();
    const where = {
      repo: {
        OR: [
          { ownerId: req.user.id },
          { collaborators: { some: { userId: req.user.id } } },
        ],
      },
    };
    if (status && ["OPEN", "CLOSED"].includes(status)) {
      where.status = status;
    }

    const issues = await prisma.issue.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        author: { select: publicProfileSelect },
        repo: {
          select: {
            slug: true,
            name: true,
            owner: { select: { username: true } },
          },
        },
        _count: { select: { comments: true } },
      },
    });
    return res.json({ issues });
  } catch (err) {
    console.error("Global issues error:", err);
    return res.status(500).json({ error: "Failed to load issues" });
  }
});

// GET /api/discussions — discussions across user's accessible repositories
router.get("/discussions", requireAuth, async (req, res) => {
  try {
    const discussions = await prisma.discussion.findMany({
      where: {
        repo: {
          OR: [
            { ownerId: req.user.id },
            { collaborators: { some: { userId: req.user.id } } },
          ],
        },
      },
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
      take: 50,
      include: {
        author: { select: publicProfileSelect },
        repo: {
          select: {
            slug: true,
            name: true,
            owner: { select: { username: true } },
          },
        },
        _count: { select: { replies: true, upvotes: true } },
      },
    });
    return res.json({ discussions });
  } catch (err) {
    console.error("Global discussions error:", err);
    return res.status(500).json({ error: "Failed to load discussions" });
  }
});

export default router;
