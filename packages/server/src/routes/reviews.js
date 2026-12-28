import express from "express";
import { prisma } from "../lib/prisma.js";
import { publicProfileSelect } from "../lib/config.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { requireRepoAccess } from "../middleware/repoAccess.js";
import {
  diffTrees,
  getExistingRepoDir,
  isAncestorCommit,
  readBranchCommit,
  readCommitHistoryFromDisk,
  readCommitObject,
  writeBranchCommit,
} from "../lib/storage.js";

const router = express.Router();

function parseReviewId(raw) {
  const id = Number.parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0 || String(id) !== String(raw).trim()) {
    return null;
  }
  return id;
}

function serializeComment(c) {
  return {
    id: c.id,
    reviewId: c.reviewId,
    text: c.text,
    body: c.text,
    file: c.file,
    filePath: c.file,
    lineNumber: c.lineNumber ?? null,
    author: c.author,
    createdAt: c.createdAt,
  };
}

// GET /api/repos/:owner/:repo/reviews
router.get(
  "/:owner/:repo/reviews",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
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
          author: { select: publicProfileSelect },
          _count: { select: { comments: true } },
        },
      });

      return res.json({ reviews });
    } catch (err) {
      console.error("List reviews error:", err);
      return res.status(500).json({ error: "Failed to load reviews" });
    }
  }
);

// POST /api/repos/:owner/:repo/reviews
router.post(
  "/:owner/:repo/reviews",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const { title, description = "", sourceBranch, targetBranch } = req.body;
      const target = String(targetBranch || "").trim() || req.repo.defaultBranch || "main";
      const source = String(sourceBranch || "").trim();

      if (!title?.trim() || !source) {
        return res.status(400).json({ error: "Title and sourceBranch are required" });
      }
      if (source === target) {
        return res.status(400).json({ error: "Source and target branches must be different" });
      }

      const [src, dst] = await Promise.all([
        prisma.branch.findFirst({ where: { repoId: req.repo.id, name: source } }),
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
          description: String(description || "").trim(),
          sourceBranch: src.name,
          targetBranch: dst.name,
          status: "OPEN",
        },
        include: {
          author: { select: publicProfileSelect },
        },
      });

      return res.status(201).json({ review });
    } catch (err) {
      console.error("Create review error:", err);
      return res.status(500).json({ error: "Failed to create review" });
    }
  }
);

// GET /api/repos/:owner/:repo/reviews/:reviewId
router.get(
  "/:owner/:repo/reviews/:reviewId",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const reviewId = parseReviewId(req.params.reviewId);
      if (!reviewId) {
        return res.status(400).json({ error: "Invalid review ID" });
      }

      const review = await prisma.review.findFirst({
        where: { id: reviewId, repoId: req.repo.id },
        include: {
          author: { select: publicProfileSelect },
          comments: {
            orderBy: { createdAt: "asc" },
            include: { author: { select: publicProfileSelect } },
          },
        },
      });

      if (!review) {
        return res.status(404).json({ error: "Review not found" });
      }

      const repoDir = getExistingRepoDir(req.repo.owner.username, req.repo.slug);
      let commits = [];
      let diffs = [];
      let diverged = false;

      if (repoDir) {
        const srcHash = readBranchCommit(repoDir, review.sourceBranch);
        const dstHash = readBranchCommit(repoDir, review.targetBranch);

        if (srcHash && dstHash && review.status === "OPEN") {
          diverged = !isAncestorCommit(repoDir, dstHash, srcHash);
        }

        if (srcHash) {
          const srcHistory = readCommitHistoryFromDisk(repoDir, srcHash);
          const dstSet = new Set(
            dstHash ? readCommitHistoryFromDisk(repoDir, dstHash).map((c) => c.hash) : []
          );
          commits = srcHistory
            .filter((c) => !dstSet.has(c.hash))
            .map((c) => ({
              hash: c.hash,
              message: c.message,
              author: c.author,
              date: c.timestamp,
              verified: true,
            }));

          const srcObj = readCommitObject(repoDir, srcHash);
          const dstObj = dstHash ? readCommitObject(repoDir, dstHash) : null;
          if (srcObj?.tree) {
            diffs = diffTrees(repoDir, dstObj?.tree || null, srcObj.tree).changedFiles;
          }
        }
      }

      return res.json({
        review: {
          ...review,
          comments: review.comments.map(serializeComment),
          diverged,
        },
        commits,
        diffs,
      });
    } catch (err) {
      console.error("Get review error:", err);
      return res.status(500).json({ error: "Failed to load review" });
    }
  }
);

// POST /api/repos/:owner/:repo/reviews/:reviewId/comments
router.post(
  "/:owner/:repo/reviews/:reviewId/comments",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const reviewId = parseReviewId(req.params.reviewId);
      if (!reviewId) {
        return res.status(400).json({ error: "Invalid review ID" });
      }

      const content = String(req.body.body ?? req.body.text ?? "").trim();
      const file = req.body.filePath ?? req.body.file ?? null;
      const lineNumber =
        req.body.lineNumber !== undefined && req.body.lineNumber !== null
          ? Number.parseInt(req.body.lineNumber, 10) || null
          : null;

      if (!content) {
        return res.status(400).json({ error: "Comment body is required" });
      }

      const review = await prisma.review.findFirst({
        where: { id: reviewId, repoId: req.repo.id },
      });
      if (!review) {
        return res.status(404).json({ error: "Review not found" });
      }

      const comment = await prisma.comment.create({
        data: {
          reviewId: review.id,
          authorId: req.user.id,
          text: content,
          file: file ? String(file) : null,
          lineNumber,
        },
        include: { author: { select: publicProfileSelect } },
      });

      return res.status(201).json({ comment: serializeComment(comment) });
    } catch (err) {
      console.error("Create review comment error:", err);
      return res.status(500).json({ error: "Failed to add comment" });
    }
  }
);

// PATCH /api/repos/:owner/:repo/reviews/:reviewId/status
router.patch(
  "/:owner/:repo/reviews/:reviewId/status",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      const reviewId = parseReviewId(req.params.reviewId);
      if (!reviewId) {
        return res.status(400).json({ error: "Invalid review ID" });
      }

      const status = String(req.body.status || "").trim().toUpperCase();
      if (!["OPEN", "CLOSED"].includes(status)) {
        return res.status(400).json({ error: "Status must be OPEN or CLOSED" });
      }

      const review = await prisma.review.findFirst({
        where: { id: reviewId, repoId: req.repo.id },
      });
      if (!review) return res.status(404).json({ error: "Review not found" });
      if (review.status.toUpperCase() === "MERGED") {
        return res.status(409).json({ error: "Merged reviews cannot be reopened" });
      }

      const updated = await prisma.review.update({
        where: { id: review.id },
        data: { status },
        include: { author: { select: publicProfileSelect } },
      });

      return res.json({ review: updated });
    } catch (err) {
      console.error("Update review status error:", err);
      return res.status(500).json({ error: "Failed to update review status" });
    }
  }
);

// POST /api/repos/:owner/:repo/reviews/:reviewId/merge
router.post(
  "/:owner/:repo/reviews/:reviewId/merge",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      const reviewId = parseReviewId(req.params.reviewId);
      if (!reviewId) {
        return res.status(400).json({ error: "Invalid review ID" });
      }

      const review = await prisma.review.findFirst({
        where: { id: reviewId, repoId: req.repo.id },
      });
      if (!review) return res.status(404).json({ error: "Review not found" });
      if (review.status.toUpperCase() !== "OPEN") {
        return res.status(409).json({ error: `Cannot merge a ${review.status} review` });
      }

      const [sourceBranch, targetBranch] = await Promise.all([
        prisma.branch.findFirst({ where: { repoId: req.repo.id, name: review.sourceBranch } }),
        prisma.branch.findFirst({ where: { repoId: req.repo.id, name: review.targetBranch } }),
      ]);
      if (!sourceBranch || !targetBranch) {
        return res.status(404).json({ error: "Source or target branch no longer exists" });
      }

      const repoDir = getExistingRepoDir(req.repo.owner.username, req.repo.slug);
      const srcHash =
        (repoDir ? readBranchCommit(repoDir, review.sourceBranch) : null) ||
        sourceBranch.commitHash;
      const dstHash =
        (repoDir ? readBranchCommit(repoDir, review.targetBranch) : null) ||
        targetBranch.commitHash;

      if (repoDir && srcHash && dstHash && !isAncestorCommit(repoDir, dstHash, srcHash)) {
        return res.status(409).json({
          error: "Branches have diverged. Fast-forward merge is not possible.",
        });
      }

      const merged = await prisma.$transaction(async (tx) => {
        if (srcHash) {
          await tx.branch.update({
            where: { id: targetBranch.id },
            data: { commitHash: srcHash },
          });
        }

        return tx.review.update({
          where: { id: review.id },
          data: {
            status: "MERGED",
            mergedAt: new Date(),
            mergedById: req.user.id,
          },
          include: { author: { select: publicProfileSelect } },
        });
      });

      if (repoDir && srcHash) {
        writeBranchCommit(repoDir, review.targetBranch, srcHash);
      }

      return res.json({ review: merged });
    } catch (err) {
      console.error("Merge review error:", err);
      return res.status(500).json({ error: "Failed to merge review" });
    }
  }
);

export default router;
