import express from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRepoAccess } from "../middleware/repoAccess.js";

const router = express.Router();

// GET /api/repos/:owner/:repo/reviews — list reviews (optional ?status=OPEN|MERGED|CLOSED)
router.get("/:owner/:repo/reviews", requireAuth, requireRepoAccess("READ"), async (req, res) => {
  try {
    const status = req.query.status?.trim().toUpperCase();
    const where = { repoId: req.repo.id };
    if (status && ["OPEN", "MERGED", "CLOSED"].includes(status)) {
      where.status = status;
    }

    const reviews = await prisma.review.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
        _count: { select: { comments: true } },
      },
    });

    return res.json({ reviews });
  } catch (err) {
    console.error("List reviews error:", err);
    return res.status(500).json({ error: "Failed to load reviews" });
  }
});

// POST /api/repos/:owner/:repo/reviews — open a new review / merge request
router.post("/:owner/:repo/reviews", requireAuth, requireRepoAccess("READ"), async (req, res) => {
  try {
    const { title, description = "", sourceBranch, targetBranch } = req.body;
    const target = targetBranch?.trim() || req.repo.defaultBranch || "main";

    if (!title?.trim() || !sourceBranch?.trim()) {
      return res.status(400).json({ error: "Title and sourceBranch are required" });
    }
    if (sourceBranch.trim() === target) {
      return res.status(400).json({ error: "Source and target branches must be different" });
    }

    const [src, dst] = await Promise.all([
      prisma.branch.findFirst({ where: { repoId: req.repo.id, name: sourceBranch.trim() } }),
      prisma.branch.findFirst({ where: { repoId: req.repo.id, name: target } }),
    ]);

    if (!src || !dst) {
      return res.status(404).json({ error: "Source or target branch not found" });
    }

    const review = await prisma.review.create({
      data: {
        repoId: req.repo.id,
        authorId: req.user.id,
        title: title.trim(),
        description: description.trim(),
        sourceBranch: src.name,
        targetBranch: dst.name,
        status: "OPEN",
      },
      include: {
        author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
      },
    });

    return res.status(201).json({ review });
  } catch (err) {
    console.error("Create review error:", err);
    return res.status(500).json({ error: "Failed to create review" });
  }
});

// GET /api/repos/:owner/:repo/reviews/:reviewId — single review + comments
router.get(
  "/:owner/:repo/reviews/:reviewId",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const review = await prisma.review.findFirst({
        where: { id: req.params.reviewId, repoId: req.repo.id },
        include: {
          author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
          comments: {
            orderBy: { createdAt: "asc" },
            include: {
              author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
            },
          },
        },
      });

      if (!review) {
        return res.status(404).json({ error: "Review not found" });
      }

      return res.json({ review });
    } catch (err) {
      console.error("Get review error:", err);
      return res.status(500).json({ error: "Failed to load review" });
    }
  }
);

// POST /api/repos/:owner/:repo/reviews/:reviewId/comments — add review comment
router.post(
  "/:owner/:repo/reviews/:reviewId/comments",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const { body, filePath = null, lineNumber = null } = req.body;
      if (!body?.trim()) {
        return res.status(400).json({ error: "Comment body is required" });
      }

      const review = await prisma.review.findFirst({
        where: { id: req.params.reviewId, repoId: req.repo.id },
      });
      if (!review) {
        return res.status(404).json({ error: "Review not found" });
      }

      const comment = await prisma.reviewComment.create({
        data: {
          reviewId: review.id,
          authorId: req.user.id,
          body: body.trim(),
          filePath,
          lineNumber,
        },
        include: {
          author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
        },
      });

      return res.status(201).json({ comment });
    } catch (err) {
      console.error("Create review comment error:", err);
      return res.status(500).json({ error: "Failed to add comment" });
    }
  }
);

// PATCH /api/repos/:owner/:repo/reviews/:reviewId/status — CLOSE or REOPEN
router.patch(
  "/:owner/:repo/reviews/:reviewId/status",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      const { status } = req.body;
      if (!["OPEN", "CLOSED"].includes(status)) {
        return res.status(400).json({ error: "Status must be OPEN or CLOSED" });
      }

      const review = await prisma.review.findFirst({
        where: { id: req.params.reviewId, repoId: req.repo.id },
      });
      if (!review) return res.status(404).json({ error: "Review not found" });
      if (review.status === "MERGED") {
        return res.status(409).json({ error: "Merged reviews cannot be reopened" });
      }

      const updated = await prisma.review.update({
        where: { id: review.id },
        data: { status },
      });

      return res.json({ review: updated });
    } catch (err) {
      console.error("Update review status error:", err);
      return res.status(500).json({ error: "Failed to update review status" });
    }
  }
);

// POST /api/repos/:owner/:repo/reviews/:reviewId/merge — advance target branch pointer & mark MERGED
router.post(
  "/:owner/:repo/reviews/:reviewId/merge",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      const review = await prisma.review.findFirst({
        where: { id: req.params.reviewId, repoId: req.repo.id },
      });
      if (!review) return res.status(404).json({ error: "Review not found" });
      if (review.status !== "OPEN") {
        return res.status(409).json({ error: `Cannot merge a ${review.status} review` });
      }

      const [sourceBranch, targetBranch] = await Promise.all([
        prisma.branch.findFirst({ where: { repoId: req.repo.id, name: review.sourceBranch } }),
        prisma.branch.findFirst({ where: { repoId: req.repo.id, name: review.targetBranch } }),
      ]);

      if (!sourceBranch || !targetBranch) {
        return res.status(404).json({ error: "Source or target branch no longer exists" });
      }

      const merged = await prisma.$transaction(async (tx) => {
        if (sourceBranch.commitHash) {
          await tx.branch.update({
            where: { id: targetBranch.id },
            data: { commitHash: sourceBranch.commitHash },
          });
        }

        return tx.review.update({
          where: { id: review.id },
          data: {
            status: "MERGED",
            mergedAt: new Date(),
            mergedById: req.user.id,
          },
        });
      });

      return res.json({ review: merged });
    } catch (err) {
      console.error("Merge review error:", err);
      return res.status(500).json({ error: "Failed to merge review" });
    }
  }
);

export default router;
