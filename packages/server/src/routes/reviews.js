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
import {
  checkGitMergeStatus,
  deleteGitRef,
  executeGitMerge,
  fetchBranchToTempRef,
  getGitCommits,
  getGitDiffRange,
  getGitRepoPath,
  hasGitRepo,
  resolveGitRef,
  syncGitRepoToDb,
} from "../lib/git.js";
import { emitRepoEvent, emitReviewEvent } from "../lib/realtime.js";
import { getMatchingProtectionRules } from "../lib/ci.js";
import { dispatchRepoWebhooks } from "../lib/webhooks.js";

const router = express.Router();

const reviewInclude = {
  author: { select: publicProfileSelect },
  sourceRepo: {
    select: {
      id: true,
      name: true,
      slug: true,
      owner: { select: { id: true, username: true, displayName: true } },
      org: { select: { slug: true, name: true } },
    },
  },
  decisions: {
    orderBy: { createdAt: "desc" },
    include: { author: { select: publicProfileSelect } },
  },
  _count: { select: { comments: true } },
};

function parsePositiveInt(raw) {
  const num = Number.parseInt(raw, 10);
  if (!Number.isInteger(num) || num <= 0 || String(num) !== String(raw).trim()) {
    return null;
  }
  return num;
}

function serializeComment(c) {
  return {
    id: c.id,
    reviewId: c.reviewId,
    parentId: c.parentId ?? null,
    text: c.text,
    body: c.text,
    file: c.file,
    filePath: c.file,
    lineNumber: c.lineNumber ?? null,
    side: c.side ?? null,
    commitHash: c.commitHash ?? null,
    resolved: Boolean(c.resolved),
    resolvedById: c.resolvedById ?? null,
    resolvedAt: c.resolvedAt ?? null,
    author: c.author,
    createdAt: c.createdAt,
  };
}

async function findReviewByParam(repoId, rawParam, extraInclude = {}) {
  const num = parsePositiveInt(rawParam);
  if (!num) return null;

  const byNumber = await prisma.review.findFirst({
    where: { repoId, number: num },
    include: { ...reviewInclude, ...extraInclude },
  });
  if (byNumber) return byNumber;

  return prisma.review.findFirst({
    where: { repoId, id: num },
    include: { ...reviewInclude, ...extraInclude },
  });
}

function summarizeDecisions(decisions = []) {
  const latestByUser = new Map();
  for (const d of decisions) {
    if (!latestByUser.has(d.authorId)) {
      latestByUser.set(d.authorId, d);
    }
  }
  const latest = Array.from(latestByUser.values());
  return {
    reviewers: latest.map((d) => ({
      userId: d.authorId,
      username: d.author?.username || "reviewer",
      name: d.author?.displayName || d.author?.username || "Reviewer",
      avatarUrl: d.author?.avatarUrl || null,
      status:
        d.state === "APPROVED"
          ? "Approved"
          : d.state === "CHANGES_REQUESTED"
          ? "Changes requested"
          : "Commented",
      state: d.state,
      body: d.body || "",
      createdAt: d.createdAt,
    })),
    approvalsCount: latest.filter((d) => d.state === "APPROVED").length,
    changesRequestedCount: latest.filter((d) => d.state === "CHANGES_REQUESTED").length,
  };
}

async function resolvePrHeadRef(targetRepo, review) {
  const targetOwner = targetRepo.org?.slug || targetRepo.owner.username;
  const targetSlug = targetRepo.slug;
  const targetGitDir = getGitRepoPath(targetOwner, targetSlug);
  const isCrossFork =
    review.sourceRepo && review.sourceRepo.id !== targetRepo.id;

  if (!isCrossFork) {
    return {
      headRef: `refs/heads/${review.sourceBranch}`,
      tempRef: null,
      gitDir: targetGitDir,
      isCrossFork: false,
    };
  }

  const sourceOwner = review.sourceRepo.org?.slug || review.sourceRepo.owner.username;
  const sourceSlug = review.sourceRepo.slug;
  if (!hasGitRepo(sourceOwner, sourceSlug)) {
    return { headRef: null, tempRef: null, gitDir: targetGitDir, isCrossFork: true };
  }

  const sourceGitDir = getGitRepoPath(sourceOwner, sourceSlug);
  const tempRef = `refs/vh-tmp/pr-${review.number}`;
  const fetched = await fetchBranchToTempRef(
    targetGitDir,
    sourceGitDir,
    review.sourceBranch,
    tempRef
  );
  return {
    headRef: fetched ? tempRef : null,
    tempRef: fetched ? tempRef : null,
    gitDir: targetGitDir,
    isCrossFork: true,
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
        orderBy: { number: "desc" },
        include: reviewInclude,
      });

      return res.json({
        reviews: reviews.map((r) => ({
          ...r,
          ...summarizeDecisions(r.decisions),
        })),
      });
    } catch (err) {
      console.error("List reviews error:", err);
      return res.status(500).json({ error: "Failed to load reviews" });
    }
  }
);

// POST /api/repos/:owner/:repo/reviews — supports same-repo AND cross-fork PRs
router.post(
  "/:owner/:repo/reviews",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const {
        title,
        description = "",
        sourceBranch,
        targetBranch,
        sourceRepoOwner,
        sourceRepoSlug,
        isDraft = false,
      } = req.body;

      const target = String(targetBranch || "").trim() || req.repo.defaultBranch || "main";
      const source = String(sourceBranch || "").trim();

      if (!title?.trim() || !source) {
        return res.status(400).json({ error: "Title and sourceBranch are required" });
      }

      let sourceRepo = req.repo;
      const targetNs = req.repo.org?.slug || req.repo.owner.username;
      const isCrossForkRequest =
        sourceRepoOwner &&
        sourceRepoSlug &&
        (sourceRepoOwner.toLowerCase() !== targetNs.toLowerCase() ||
          sourceRepoSlug.toLowerCase() !== req.repo.slug.toLowerCase());

      if (isCrossForkRequest) {
        sourceRepo = await prisma.repository.findFirst({
          where: {
            slug: { equals: sourceRepoSlug, mode: "insensitive" },
            OR: [
              { orgId: null, owner: { username: { equals: sourceRepoOwner, mode: "insensitive" } } },
              { org: { slug: { equals: sourceRepoOwner, mode: "insensitive" } } },
            ],
          },
          include: {
            owner: { select: { id: true, username: true, displayName: true } },
            org: { select: { slug: true, members: { where: { userId: req.user.id }, select: { role: true } } } },
            collaborators: { where: { userId: req.user.id }, select: { role: true } },
          },
        });
        if (!sourceRepo) {
          return res.status(404).json({ error: "Source fork repository not found" });
        }
        const canReadSource =
          sourceRepo.isPublic ||
          sourceRepo.ownerId === req.user.id ||
          sourceRepo.collaborators.length > 0 ||
          Boolean(sourceRepo.org?.members?.length);
        if (!canReadSource) {
          return res.status(403).json({ error: "Access denied to source fork repository" });
        }
      } else if (source === target) {
        return res.status(400).json({ error: "Source and target branches must be different" });
      }

      const [srcBranch, dstBranch] = await Promise.all([
        prisma.branch.findFirst({ where: { repoId: sourceRepo.id, name: source } }),
        prisma.branch.findFirst({ where: { repoId: req.repo.id, name: target } }),
      ]);

      if (!srcBranch || !dstBranch) {
        return res.status(404).json({ error: "Source or target branch not found" });
      }

      const review = await prisma.$transaction(async (tx) => {
        const updatedRepo = await tx.repository.update({
          where: { id: req.repo.id },
          data: { nextReviewNumber: { increment: 1 } },
          select: { nextReviewNumber: true },
        });
        const number = updatedRepo.nextReviewNumber - 1;

        return tx.review.create({
          data: {
            number,
            repoId: req.repo.id,
            sourceRepoId: sourceRepo.id,
            authorId: req.user.id,
            title: title.trim(),
            description: String(description || "").trim(),
            sourceBranch: srcBranch.name,
            targetBranch: dstBranch.name,
            headCommitHash: srcBranch.commitHash || null,
            baseCommitHash: dstBranch.commitHash || null,
            isDraft: Boolean(isDraft),
            status: "OPEN",
          },
          include: reviewInclude,
        });
      });

      emitRepoEvent(targetNs, req.repo.slug, "review:created", {
        review: { ...review, ...summarizeDecisions(review.decisions) },
      });
      dispatchRepoWebhooks(req.repo.id, "review.opened", {
        repository: `${targetNs}/${req.repo.slug}`,
        reviewNumber: review.number,
        title: review.title,
        author: req.user.username,
        sourceBranch: review.sourceBranch,
        targetBranch: review.targetBranch,
      });

      return res.status(201).json({ review });
    } catch (err) {
      console.error("Create review error:", err);
      return res.status(500).json({ error: "Failed to create review" });
    }
  }
);

// GET /api/repos/:owner/:repo/reviews/:reviewId — real Git diffs, commits, conflict status, threads
router.get(
  "/:owner/:repo/reviews/:reviewId",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const review = await findReviewByParam(req.repo.id, req.params.reviewId, {
        comments: {
          orderBy: { createdAt: "asc" },
          include: { author: { select: publicProfileSelect } },
        },
      });
      if (!review) {
        return res.status(404).json({ error: "Review not found" });
      }

      const ownerUsername = req.repo.org?.slug || req.repo.owner.username;
      const slug = req.repo.slug;
      let commits = [];
      let diffs = [];
      let mergeStatus = {
        state: "clean",
        canFastForward: true,
        conflictFiles: [],
      };

      if (hasGitRepo(ownerUsername, slug)) {
        const { headRef, tempRef, gitDir } = await resolvePrHeadRef(req.repo, review);
        const targetRef = `refs/heads/${review.targetBranch}`;

        if (review.status === "MERGED" && review.mergeCommitHash) {
          const base = review.baseCommitHash;
          const head = review.mergeCommitHash;
          if (base && head) {
            commits = await getGitCommits(gitDir, `${base}..${head}`, 100);
            diffs = (await getGitDiffRange(gitDir, base, head)).changedFiles;
          }
          mergeStatus = { state: "merged", canFastForward: false, conflictFiles: [] };
        } else if (headRef) {
          mergeStatus = await checkGitMergeStatus(gitDir, targetRef, headRef);
          commits = await getGitCommits(gitDir, `${targetRef}..${headRef}`, 100);
          diffs = (await getGitDiffRange(gitDir, targetRef, headRef)).changedFiles;
        }
        if (tempRef) await deleteGitRef(gitDir, tempRef);
      } else {
        const repoDir = getExistingRepoDir(ownerUsername, slug);
        if (repoDir) {
          const srcHash = readBranchCommit(repoDir, review.sourceBranch);
          const dstHash = readBranchCommit(repoDir, review.targetBranch);
          const diverged =
            Boolean(srcHash && dstHash && review.status === "OPEN") &&
            !isAncestorCommit(repoDir, dstHash, srcHash);
          mergeStatus = {
            state: diverged ? "conflict" : "fast_forward",
            canFastForward: !diverged,
            conflictFiles: [],
          };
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
                author: { username: c.author || ownerUsername },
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
      }

      const decisionSummary = summarizeDecisions(review.decisions);
      const protectionRules = await getMatchingProtectionRules(req.repo.id, review.targetBranch);
      const requiredApprovals = Math.max(0, ...protectionRules.map((r) => r.requiredApprovals || 0));
      const requiredContexts = Array.from(
        new Set(protectionRules.flatMap((r) => (r.requireStatusChecks ? r.requiredCheckContexts || [] : [])))
      );
      const commitHashForChecks = review.headCommitHash || commits[0]?.hash || "";
      const commitStatuses = commitHashForChecks
        ? await prisma.commitStatus.findMany({
            where: { repoId: req.repo.id, commitHash: { startsWith: commitHashForChecks.slice(0, 12) } },
          })
        : [];
      const failedRequiredChecks = requiredContexts.filter(
        (ctx) => !commitStatuses.some((s) => s.context === ctx && s.state === "success")
      );
      const checks = [
        {
          label:
            mergeStatus.state === "conflict"
              ? `Merge conflicts in ${mergeStatus.conflictFiles.length} file(s)`
              : "No merge conflicts detected",
          ok: mergeStatus.state !== "conflict",
        },
        {
          label:
            requiredApprovals > 0
              ? `Approvals: ${decisionSummary.approvalsCount} / ${requiredApprovals} required`
              : `${decisionSummary.approvalsCount} approval(s) recorded`,
          ok:
            decisionSummary.changesRequestedCount === 0 &&
            decisionSummary.approvalsCount >= requiredApprovals,
        },
        ...commitStatuses.map((s) => ({
          label: `${s.context}: ${s.state}${s.description ? ` — ${s.description}` : ""}`,
          ok: s.state === "success",
        })),
        ...failedRequiredChecks.map((ctx) => ({
          label: `Required check missing/failing: ${ctx}`,
          ok: false,
        })),
      ];

      return res.json({
        review: {
          ...review,
          repoId: req.repo.id,
          comments: review.comments.map(serializeComment),
          diverged: mergeStatus.state === "conflict",
          mergeStatus,
          ...decisionSummary,
          checks,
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

// POST /api/repos/:owner/:repo/reviews/:reviewId/comments — flat or anchored/threaded inline comment
router.post(
  "/:owner/:repo/reviews/:reviewId/comments",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const review = await findReviewByParam(req.repo.id, req.params.reviewId);
      if (!review) {
        return res.status(404).json({ error: "Review not found" });
      }

      const content = String(req.body.body ?? req.body.text ?? "").trim();
      if (!content) {
        return res.status(400).json({ error: "Comment body is required" });
      }

      const file = req.body.filePath ?? req.body.file ?? null;
      const lineNumber =
        req.body.lineNumber !== undefined && req.body.lineNumber !== null
          ? Number.parseInt(req.body.lineNumber, 10) || null
          : null;
      const side = ["old", "new"].includes(req.body.side) ? req.body.side : null;
      const commitHash = req.body.commitHash ? String(req.body.commitHash) : review.headCommitHash || null;
      const parentId = req.body.parentId ? String(req.body.parentId) : null;

      const comment = await prisma.comment.create({
        data: {
          reviewId: review.id,
          authorId: req.user.id,
          parentId,
          text: content,
          file: file ? String(file) : null,
          lineNumber,
          side,
          commitHash,
        },
        include: { author: { select: publicProfileSelect } },
      });

      const serialized = serializeComment(comment);
      emitReviewEvent(req.repo.id, review.number, "comment:created", { comment: serialized });
      emitReviewEvent(req.repo.id, review.id, "comment:created", { comment: serialized });

      return res.status(201).json({ comment: serialized });
    } catch (err) {
      console.error("Create review comment error:", err);
      return res.status(500).json({ error: "Failed to add comment" });
    }
  }
);

// PATCH /api/repos/:owner/:repo/reviews/:reviewId/comments/:commentId/resolve
router.patch(
  "/:owner/:repo/reviews/:reviewId/comments/:commentId/resolve",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const review = await findReviewByParam(req.repo.id, req.params.reviewId);
      if (!review) return res.status(404).json({ error: "Review not found" });

      const existing = await prisma.comment.findFirst({
        where: { id: req.params.commentId, reviewId: review.id },
      });
      if (!existing) return res.status(404).json({ error: "Comment not found" });

      const resolved =
        typeof req.body.resolved === "boolean" ? req.body.resolved : !existing.resolved;

      const updated = await prisma.comment.update({
        where: { id: existing.id },
        data: {
          resolved,
          resolvedById: resolved ? req.user.id : null,
          resolvedAt: resolved ? new Date() : null,
        },
        include: { author: { select: publicProfileSelect } },
      });

      const serialized = serializeComment(updated);
      emitReviewEvent(req.repo.id, review.number, "comment:updated", { comment: serialized });
      return res.json({ comment: serialized });
    } catch (err) {
      console.error("Resolve comment error:", err);
      return res.status(500).json({ error: "Failed to update comment resolution" });
    }
  }
);

// POST /api/repos/:owner/:repo/reviews/:reviewId/decisions — APPROVED | CHANGES_REQUESTED | COMMENTED
router.post(
  "/:owner/:repo/reviews/:reviewId/decisions",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const review = await findReviewByParam(req.repo.id, req.params.reviewId);
      if (!review) return res.status(404).json({ error: "Review not found" });

      const state = String(req.body.state || "").trim().toUpperCase();
      if (!["APPROVED", "CHANGES_REQUESTED", "COMMENTED"].includes(state)) {
        return res
          .status(400)
          .json({ error: "State must be APPROVED, CHANGES_REQUESTED, or COMMENTED" });
      }

      const decision = await prisma.reviewDecision.create({
        data: {
          reviewId: review.id,
          authorId: req.user.id,
          state,
          body: String(req.body.body || "").trim() || null,
          commitHash: review.headCommitHash || null,
        },
        include: { author: { select: publicProfileSelect } },
      });

      const refreshed = await prisma.review.findUnique({
        where: { id: review.id },
        include: reviewInclude,
      });
      const summary = summarizeDecisions(refreshed.decisions);

      emitReviewEvent(req.repo.id, review.number, "decision:created", {
        decision,
        ...summary,
      });

      return res.status(201).json({ decision, ...summary });
    } catch (err) {
      console.error("Submit review decision error:", err);
      return res.status(500).json({ error: "Failed to submit review decision" });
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
      const status = String(req.body.status || "").trim().toUpperCase();
      if (!["OPEN", "CLOSED"].includes(status)) {
        return res.status(400).json({ error: "Status must be OPEN or CLOSED" });
      }

      const review = await findReviewByParam(req.repo.id, req.params.reviewId);
      if (!review) return res.status(404).json({ error: "Review not found" });
      if (review.status.toUpperCase() === "MERGED") {
        return res.status(409).json({ error: "Merged reviews cannot be reopened" });
      }

      const updated = await prisma.review.update({
        where: { id: review.id },
        data: { status },
        include: reviewInclude,
      });

      emitReviewEvent(req.repo.id, review.number, "review:status", {
        review: updated,
      });
      emitRepoEvent(req.repo.org?.slug || req.repo.owner.username, req.repo.slug, "review:updated", {
        review: updated,
      });

      return res.json({ review: updated });
    } catch (err) {
      console.error("Update review status error:", err);
      return res.status(500).json({ error: "Failed to update review status" });
    }
  }
);

// POST /api/repos/:owner/:repo/reviews/:reviewId/merge — real Git 3-way merge / squash / ff
router.post(
  "/:owner/:repo/reviews/:reviewId/merge",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      const strategy = ["ff", "merge", "squash"].includes(req.body?.strategy)
        ? req.body.strategy
        : "merge";

      const review = await findReviewByParam(req.repo.id, req.params.reviewId, {
        decisions: { orderBy: { createdAt: "desc" } },
      });
      if (!review) return res.status(404).json({ error: "Review not found" });
      if (review.status.toUpperCase() !== "OPEN") {
        return res.status(409).json({ error: `Cannot merge a ${review.status} review` });
      }

      // Enforce Branch Protection Rules before merging
      const protectionRules = await getMatchingProtectionRules(req.repo.id, review.targetBranch);
      if (protectionRules.length > 0) {
        const decisionSummary = summarizeDecisions(review.decisions);
        const requiredApprovals = Math.max(0, ...protectionRules.map((r) => r.requiredApprovals || 0));
        if (decisionSummary.changesRequestedCount > 0) {
          return res.status(409).json({
            error: "Cannot merge while reviewers have requested changes.",
          });
        }
        if (decisionSummary.approvalsCount < requiredApprovals) {
          return res.status(409).json({
            error: `Branch protection requires ${requiredApprovals} approval(s) (currently ${decisionSummary.approvalsCount}).`,
          });
        }
        const requiredContexts = Array.from(
          new Set(protectionRules.flatMap((r) => (r.requireStatusChecks ? r.requiredCheckContexts || [] : [])))
        );
        if (requiredContexts.length > 0 && review.headCommitHash) {
          const statuses = await prisma.commitStatus.findMany({
            where: { repoId: req.repo.id, commitHash: { startsWith: review.headCommitHash.slice(0, 12) } },
          });
          const missing = requiredContexts.filter(
            (ctx) => !statuses.some((s) => s.context === ctx && s.state === "success")
          );
          if (missing.length > 0) {
            return res.status(409).json({
              error: `Required status check(s) have not passed: ${missing.join(", ")}`,
            });
          }
        }
      }

      const ownerUsername = req.repo.org?.slug || req.repo.owner.username;
      const slug = req.repo.slug;
      let mergeResult = {
        mergeCommitHash: null,
        baseCommitHash: null,
        headCommitHash: null,
        strategy,
      };

      if (hasGitRepo(ownerUsername, slug)) {
        const { headRef, tempRef, gitDir } = await resolvePrHeadRef(req.repo, review);
        if (!headRef) {
          return res.status(404).json({ error: "Source branch commit not found" });
        }
        try {
          const targetBefore = await resolveGitRef(gitDir, `refs/heads/${review.targetBranch}`);
          const result = await executeGitMerge(gitDir, {
            targetBranch: review.targetBranch,
            headRef,
            strategy,
            title: `Merge PR #${review.number}: ${review.title}`,
            description: review.description || "",
            authorName: req.user.displayName || req.user.username,
            authorEmail: req.user.email || `${req.user.username}@versionhub.local`,
          });
          mergeResult = {
            ...result,
            baseCommitHash: targetBefore || result.baseCommitHash,
          };
        } finally {
          if (tempRef) await deleteGitRef(gitDir, tempRef);
        }
      } else {
        const [sourceBranch, targetBranch] = await Promise.all([
          prisma.branch.findFirst({ where: { repoId: req.repo.id, name: review.sourceBranch } }),
          prisma.branch.findFirst({ where: { repoId: req.repo.id, name: review.targetBranch } }),
        ]);
        if (!sourceBranch || !targetBranch) {
          return res.status(404).json({ error: "Source or target branch no longer exists" });
        }
        const repoDir = getExistingRepoDir(ownerUsername, slug);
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
        if (repoDir && srcHash) {
          writeBranchCommit(repoDir, review.targetBranch, srcHash);
        }
        mergeResult = {
          mergeCommitHash: srcHash,
          baseCommitHash: dstHash,
          headCommitHash: srcHash,
          strategy: "ff",
        };
      }

      const merged = await prisma.review.update({
        where: { id: review.id },
        data: {
          status: "MERGED",
          mergeStrategy: mergeResult.strategy,
          baseCommitHash: mergeResult.baseCommitHash,
          headCommitHash: mergeResult.headCommitHash,
          mergeCommitHash: mergeResult.mergeCommitHash,
          mergedAt: new Date(),
          mergedById: req.user.id,
        },
        include: reviewInclude,
      });

      if (hasGitRepo(ownerUsername, slug)) {
        await syncGitRepoToDb(prisma, req.repo, req.user.id);
      } else if (mergeResult.mergeCommitHash) {
        await prisma.branch.updateMany({
          where: { repoId: req.repo.id, name: review.targetBranch },
          data: { commitHash: mergeResult.mergeCommitHash },
        });
      }

      emitReviewEvent(req.repo.id, review.number, "review:merged", { review: merged });
      dispatchRepoWebhooks(req.repo.id, "review.merged", {
        repository: `${ownerUsername}/${slug}`,
        reviewNumber: review.number,
        title: review.title,
        mergeCommitHash: mergeResult.mergeCommitHash,
        mergedBy: req.user.username,
      });
      emitRepoEvent(ownerUsername, slug, "repo:push", {
        repoId: req.repo.id,
        owner: ownerUsername,
        repo: slug,
        actor: req.user.username,
        branch: review.targetBranch,
        commitHash: mergeResult.mergeCommitHash,
        mergedReview: review.number,
      });

      return res.json({ review: merged });
    } catch (err) {
      if (err.status) {
        return res.status(err.status).json({
          error: err.message,
          conflictFiles: err.conflictFiles || [],
        });
      }
      console.error("Merge review error:", err);
      return res.status(500).json({ error: "Failed to merge review" });
    }
  }
);

export default router;
