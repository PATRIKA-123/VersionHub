import express from "express";
import { prisma } from "../lib/prisma.js";
import { publicProfileSelect } from "../lib/config.js";
import { createNotification } from "../lib/notifications.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { requireRepoAccess } from "../middleware/repoAccess.js";

const router = express.Router();

function parseId(raw) {
  const id = Number.parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0 || String(id) !== String(raw).trim()) {
    return null;
  }
  return id;
}

function serializeDiscussion(d, currentUserId) {
  return {
    id: d.id,
    repoId: d.repoId,
    category: d.category,
    title: d.title,
    body: d.body,
    pinned: d.pinned,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    author: d.author,
    replies: d.replies || [],
    upvotes: d._count?.upvotes ?? d.upvotes?.length ?? 0,
    upvotedByMe: Boolean(
      currentUserId && d.upvotes?.some((u) => u.userId === currentUserId)
    ),
  };
}

// GET /api/repos/:owner/:repo/discussions
router.get(
  "/:owner/:repo/discussions",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const category = req.query.category?.trim();
      const where = { repoId: req.repo.id };
      if (category && category !== "All") {
        where.category = category;
      }

      const discussions = await prisma.discussion.findMany({
        where,
        orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
        include: {
          author: { select: publicProfileSelect },
          replies: {
            orderBy: { createdAt: "asc" },
            include: { author: { select: publicProfileSelect } },
          },
          upvotes: { select: { userId: true } },
          _count: { select: { upvotes: true } },
        },
      });

      return res.json({
        discussions: discussions.map((d) => serializeDiscussion(d, req.user?.id)),
      });
    } catch (err) {
      console.error("List discussions error:", err);
      return res.status(500).json({ error: "Failed to load discussions" });
    }
  }
);

// POST /api/repos/:owner/:repo/discussions
router.post(
  "/:owner/:repo/discussions",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const title = String(req.body.title || "").trim();
      const body = String(req.body.body || "").trim();
      const category = String(req.body.category || "General").trim().slice(0, 40);

      if (!title) {
        return res.status(400).json({ error: "Discussion title is required" });
      }

      const discussion = await prisma.discussion.create({
        data: {
          repoId: req.repo.id,
          authorId: req.user.id,
          title: title.slice(0, 200),
          body,
          category: category || "General",
        },
        include: {
          author: { select: publicProfileSelect },
          replies: true,
          upvotes: { select: { userId: true } },
          _count: { select: { upvotes: true } },
        },
      });

      if (req.repo.ownerId !== req.user.id) {
        await createNotification({
          userId: req.repo.ownerId,
          title: `New discussion in ${req.repo.slug}`,
          detail: `${req.user.username}: ${discussion.title}`,
          type: "discussion",
          link: `/${req.repo.owner.username}/${req.repo.slug}/discussions`,
        });
      }

      return res
        .status(201)
        .json({ discussion: serializeDiscussion(discussion, req.user.id) });
    } catch (err) {
      console.error("Create discussion error:", err);
      return res.status(500).json({ error: "Failed to create discussion" });
    }
  }
);

// POST /api/repos/:owner/:repo/discussions/:discussionId/replies
router.post(
  "/:owner/:repo/discussions/:discussionId/replies",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const discussionId = parseId(req.params.discussionId);
      if (!discussionId) {
        return res.status(400).json({ error: "Invalid discussion ID" });
      }

      const text = String(req.body.text ?? req.body.body ?? "").trim();
      if (!text) {
        return res.status(400).json({ error: "Reply text is required" });
      }

      const discussion = await prisma.discussion.findFirst({
        where: { id: discussionId, repoId: req.repo.id },
      });
      if (!discussion) {
        return res.status(404).json({ error: "Discussion not found" });
      }

      const reply = await prisma.discussionReply.create({
        data: {
          discussionId: discussion.id,
          authorId: req.user.id,
          text,
        },
        include: { author: { select: publicProfileSelect } },
      });

      return res.status(201).json({ reply });
    } catch (err) {
      console.error("Reply discussion error:", err);
      return res.status(500).json({ error: "Failed to post reply" });
    }
  }
);

// POST /api/repos/:owner/:repo/discussions/:discussionId/upvote
router.post(
  "/:owner/:repo/discussions/:discussionId/upvote",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const discussionId = parseId(req.params.discussionId);
      if (!discussionId) {
        return res.status(400).json({ error: "Invalid discussion ID" });
      }

      const discussion = await prisma.discussion.findFirst({
        where: { id: discussionId, repoId: req.repo.id },
      });
      if (!discussion) {
        return res.status(404).json({ error: "Discussion not found" });
      }

      const existing = await prisma.discussionUpvote.findUnique({
        where: {
          discussionId_userId: {
            discussionId: discussion.id,
            userId: req.user.id,
          },
        },
      });

      let upvotedByMe = false;
      if (existing) {
        await prisma.discussionUpvote.delete({ where: { id: existing.id } });
      } else {
        await prisma.discussionUpvote.create({
          data: { discussionId: discussion.id, userId: req.user.id },
        });
        upvotedByMe = true;
      }

      const upvotes = await prisma.discussionUpvote.count({
        where: { discussionId: discussion.id },
      });

      return res.json({ upvotes, upvotedByMe });
    } catch (err) {
      console.error("Upvote discussion error:", err);
      return res.status(500).json({ error: "Failed to toggle upvote" });
    }
  }
);

export default router;
