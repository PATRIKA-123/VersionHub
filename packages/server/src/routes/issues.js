import express from "express";
import { prisma } from "../lib/prisma.js";
import { publicProfileSelect } from "../lib/config.js";
import { createNotification } from "../lib/notifications.js";
import { dispatchRepoWebhooks } from "../lib/webhooks.js";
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

// GET /api/repos/:owner/:repo/issues
router.get(
  "/:owner/:repo/issues",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const status = req.query.status?.trim().toUpperCase();
      const where = { repoId: req.repo.id };
      if (status && ["OPEN", "CLOSED"].includes(status)) {
        where.status = status;
      }

      const issues = await prisma.issue.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: {
          author: { select: publicProfileSelect },
          comments: {
            orderBy: { createdAt: "asc" },
            include: { author: { select: publicProfileSelect } },
          },
          _count: { select: { comments: true } },
        },
      });

      return res.json({ issues });
    } catch (err) {
      console.error("List issues error:", err);
      return res.status(500).json({ error: "Failed to load issues" });
    }
  }
);

// POST /api/repos/:owner/:repo/issues
router.post(
  "/:owner/:repo/issues",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const title = String(req.body.title || "").trim();
      const body = String(req.body.body || "").trim();
      const rawLabels = Array.isArray(req.body.labels)
        ? req.body.labels
        : String(req.body.labels || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
      const labels = rawLabels.slice(0, 8).map((l) => String(l).slice(0, 32));

      if (!title) {
        return res.status(400).json({ error: "Issue title is required" });
      }

      const issue = await prisma.issue.create({
        data: {
          repoId: req.repo.id,
          authorId: req.user.id,
          title: title.slice(0, 200),
          body,
          labels,
          status: "OPEN",
        },
        include: {
          author: { select: publicProfileSelect },
          comments: true,
          _count: { select: { comments: true } },
        },
      });

      const ns = req.repo.org?.slug || req.repo.owner.username;
      dispatchRepoWebhooks(req.repo.id, "issue.opened", {
        repository: `${ns}/${req.repo.slug}`,
        issueId: issue.id,
        title: issue.title,
        author: req.user.username,
        labels: issue.labels,
      });

      if (req.repo.ownerId !== req.user.id) {
        await createNotification({
          userId: req.repo.ownerId,
          title: `New issue #${issue.id} in ${req.repo.slug}`,
          detail: `${req.user.username} opened: ${issue.title}`,
          type: "issue",
          link: `/${ns}/${req.repo.slug}/issues`,
        });
      }

      return res.status(201).json({ issue });
    } catch (err) {
      console.error("Create issue error:", err);
      return res.status(500).json({ error: "Failed to create issue" });
    }
  }
);

// PATCH /api/repos/:owner/:repo/issues/:issueId
router.patch(
  "/:owner/:repo/issues/:issueId",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const issueId = parseId(req.params.issueId);
      if (!issueId) {
        return res.status(400).json({ error: "Invalid issue ID" });
      }

      const existing = await prisma.issue.findFirst({
        where: { id: issueId, repoId: req.repo.id },
      });
      if (!existing) {
        return res.status(404).json({ error: "Issue not found" });
      }

      const canModify =
        req.repoRole === "OWNER" ||
        req.repoRole === "WRITE" ||
        existing.authorId === req.user.id;
      if (!canModify) {
        return res.status(403).json({ error: "Permission denied" });
      }

      const status = String(req.body.status || "").trim().toUpperCase();
      if (!["OPEN", "CLOSED"].includes(status)) {
        return res.status(400).json({ error: "Status must be OPEN or CLOSED" });
      }

      const issue = await prisma.issue.update({
        where: { id: existing.id },
        data: { status },
        include: {
          author: { select: publicProfileSelect },
          comments: {
            orderBy: { createdAt: "asc" },
            include: { author: { select: publicProfileSelect } },
          },
          _count: { select: { comments: true } },
        },
      });

      return res.json({ issue });
    } catch (err) {
      console.error("Update issue error:", err);
      return res.status(500).json({ error: "Failed to update issue" });
    }
  }
);

// POST /api/repos/:owner/:repo/issues/:issueId/comments
router.post(
  "/:owner/:repo/issues/:issueId/comments",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const issueId = parseId(req.params.issueId);
      if (!issueId) {
        return res.status(400).json({ error: "Invalid issue ID" });
      }

      const text = String(req.body.text ?? req.body.body ?? "").trim();
      if (!text) {
        return res.status(400).json({ error: "Comment text is required" });
      }

      const issue = await prisma.issue.findFirst({
        where: { id: issueId, repoId: req.repo.id },
      });
      if (!issue) {
        return res.status(404).json({ error: "Issue not found" });
      }

      const comment = await prisma.issueComment.create({
        data: {
          issueId: issue.id,
          authorId: req.user.id,
          text,
        },
        include: { author: { select: publicProfileSelect } },
      });

      if (issue.authorId !== req.user.id) {
        const ns = req.repo.org?.slug || req.repo.owner.username;
        await createNotification({
          userId: issue.authorId,
          title: `Comment on issue #${issue.id}`,
          detail: `${req.user.username} commented in ${req.repo.slug}`,
          type: "issue",
          link: `/${ns}/${req.repo.slug}/issues`,
        });
      }

      return res.status(201).json({ comment });
    } catch (err) {
      console.error("Issue comment error:", err);
      return res.status(500).json({ error: "Failed to post comment" });
    }
  }
);

export default router;
