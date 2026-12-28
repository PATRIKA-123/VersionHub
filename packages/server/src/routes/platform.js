import express from "express";
import crypto from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { requireRepoAccess } from "../middleware/repoAccess.js";
import { deliverWebhook, dispatchRepoWebhooks, isSafeWebhookUrl } from "../lib/webhooks.js";
import { setCommitStatus, triggerBuiltInWorkflowRun } from "../lib/ci.js";
import { getGitRepoPath, hasGitRepo, isValidGitHash, resolveGitRef } from "../lib/git.js";
import { emitRepoEvent } from "../lib/realtime.js";

const router = express.Router();

// ==================================================
// Stars & Watchers
// ==================================================

router.post(
  "/:owner/:repo/star",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const existing = await prisma.repoStar.findUnique({
        where: { repoId_userId: { repoId: req.repo.id, userId: req.user.id } },
      });

      let starred = false;
      if (existing) {
        await prisma.repoStar.delete({ where: { id: existing.id } });
      } else {
        await prisma.repoStar.create({
          data: { repoId: req.repo.id, userId: req.user.id },
        });
        starred = true;
      }

      const starsCount = await prisma.repoStar.count({ where: { repoId: req.repo.id } });
      const ns = req.repo.org?.slug || req.repo.owner.username;
      emitRepoEvent(ns, req.repo.slug, "star:updated", { repoId: req.repo.id, starsCount, starred, by: req.user.username });
      dispatchRepoWebhooks(req.repo.id, "star.changed", {
        repository: `${ns}/${req.repo.slug}`,
        starred,
        starsCount,
        user: req.user.username,
      });

      return res.json({ starred, starsCount });
    } catch (err) {
      console.error("Star toggle error:", err);
      return res.status(500).json({ error: "Failed to toggle star" });
    }
  }
);

router.put(
  "/:owner/:repo/watch",
  requireAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const mode = ["all", "participating", "ignore"].includes(req.body.mode)
        ? req.body.mode
        : "all";

      await prisma.repoWatch.upsert({
        where: { repoId_userId: { repoId: req.repo.id, userId: req.user.id } },
        update: { mode },
        create: { repoId: req.repo.id, userId: req.user.id, mode },
      });

      const watchersCount = await prisma.repoWatch.count({
        where: { repoId: req.repo.id, mode: { not: "ignore" } },
      });
      return res.json({ mode, watchersCount });
    } catch (err) {
      console.error("Watch update error:", err);
      return res.status(500).json({ error: "Failed to update watch mode" });
    }
  }
);

// ==================================================
// Branch Protection Rules
// ==================================================

router.get(
  "/:owner/:repo/protections",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const rules = await prisma.branchProtection.findMany({
        where: { repoId: req.repo.id },
        orderBy: { pattern: "asc" },
      });
      return res.json({ rules });
    } catch (err) {
      console.error("List protections error:", err);
      return res.status(500).json({ error: "Failed to load branch protection rules" });
    }
  }
);

router.post(
  "/:owner/:repo/protections",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repoRole !== "OWNER") {
        return res.status(403).json({ error: "Only owners/admins can manage branch protection" });
      }
      const pattern = String(req.body.pattern || "").trim();
      if (!pattern) return res.status(400).json({ error: "Branch pattern is required (e.g. main)" });

      const requiredCheckContexts = Array.isArray(req.body.requiredCheckContexts)
        ? req.body.requiredCheckContexts.map((s) => String(s).trim()).filter(Boolean)
        : String(req.body.requiredCheckContexts || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);

      const rule = await prisma.branchProtection.upsert({
        where: { repoId_pattern: { repoId: req.repo.id, pattern } },
        update: {
          requirePr: Boolean(req.body.requirePr),
          requiredApprovals: Math.max(0, Math.min(10, Number(req.body.requiredApprovals) || 0)),
          requireStatusChecks: Boolean(req.body.requireStatusChecks),
          requiredCheckContexts,
          allowForcePush: Boolean(req.body.allowForcePush),
          allowDeletion: Boolean(req.body.allowDeletion),
        },
        create: {
          repoId: req.repo.id,
          pattern,
          requirePr: Boolean(req.body.requirePr),
          requiredApprovals: Math.max(0, Math.min(10, Number(req.body.requiredApprovals) || 0)),
          requireStatusChecks: Boolean(req.body.requireStatusChecks),
          requiredCheckContexts,
          allowForcePush: Boolean(req.body.allowForcePush),
          allowDeletion: Boolean(req.body.allowDeletion),
        },
      });
      return res.status(201).json({ rule });
    } catch (err) {
      console.error("Save protection error:", err);
      return res.status(500).json({ error: "Failed to save branch protection rule" });
    }
  }
);

router.delete(
  "/:owner/:repo/protections/:ruleId",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repoRole !== "OWNER") {
        return res.status(403).json({ error: "Only owners/admins can manage branch protection" });
      }
      await prisma.branchProtection.deleteMany({
        where: { id: req.params.ruleId, repoId: req.repo.id },
      });
      return res.json({ ok: true });
    } catch (err) {
      console.error("Delete protection error:", err);
      return res.status(500).json({ error: "Failed to delete rule" });
    }
  }
);

// ==================================================
// Outbound Webhooks + Deliveries
// ==================================================

router.get(
  "/:owner/:repo/webhooks",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repoRole !== "OWNER") {
        return res.status(403).json({ error: "Only owners/admins can manage webhooks" });
      }
      const webhooks = await prisma.webhook.findMany({
        where: { repoId: req.repo.id },
        orderBy: { createdAt: "desc" },
        include: {
          deliveries: { orderBy: { deliveredAt: "desc" }, take: 8 },
        },
      });
      return res.json({
        webhooks: webhooks.map((h) => ({
          ...h,
          secret: undefined,
          hasSecret: Boolean(h.secret),
        })),
      });
    } catch (err) {
      console.error("List webhooks error:", err);
      return res.status(500).json({ error: "Failed to load webhooks" });
    }
  }
);

router.post(
  "/:owner/:repo/webhooks",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repoRole !== "OWNER") {
        return res.status(403).json({ error: "Only owners/admins can manage webhooks" });
      }
      const url = String(req.body.url || "").trim();
      if (!isSafeWebhookUrl(url)) {
        return res.status(400).json({ error: "Provide a valid http(s) webhook URL" });
      }
      const secret = String(req.body.secret || "").trim() || crypto.randomBytes(16).toString("hex");
      const events = Array.isArray(req.body.events) && req.body.events.length > 0
        ? req.body.events.map((e) => String(e).trim()).filter(Boolean)
        : ["push", "review.opened", "review.merged", "issue.opened"];

      const webhook = await prisma.webhook.create({
        data: { repoId: req.repo.id, url, secret, events, active: true },
        include: { deliveries: true },
      });

      return res.status(201).json({
        webhook: { ...webhook, secret: undefined, hasSecret: true },
        plainSecret: secret,
      });
    } catch (err) {
      console.error("Create webhook error:", err);
      return res.status(500).json({ error: "Failed to create webhook" });
    }
  }
);

router.delete(
  "/:owner/:repo/webhooks/:hookId",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repoRole !== "OWNER") {
        return res.status(403).json({ error: "Only owners/admins can manage webhooks" });
      }
      await prisma.webhook.deleteMany({
        where: { id: req.params.hookId, repoId: req.repo.id },
      });
      return res.json({ ok: true });
    } catch (err) {
      console.error("Delete webhook error:", err);
      return res.status(500).json({ error: "Failed to delete webhook" });
    }
  }
);

router.post(
  "/:owner/:repo/webhooks/:hookId/ping",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repoRole !== "OWNER") {
        return res.status(403).json({ error: "Only owners/admins can manage webhooks" });
      }
      const hook = await prisma.webhook.findFirst({
        where: { id: req.params.hookId, repoId: req.repo.id },
      });
      if (!hook) return res.status(404).json({ error: "Webhook not found" });
      const ns = req.repo.org?.slug || req.repo.owner.username;
      const delivery = await deliverWebhook(hook, "ping", {
        repository: `${ns}/${req.repo.slug}`,
        sender: req.user.username,
        zen: "Verified history, delivered live.",
      });
      return res.json({ delivery });
    } catch (err) {
      console.error("Ping webhook error:", err);
      return res.status(500).json({ error: "Failed to ping webhook" });
    }
  }
);

router.post(
  "/:owner/:repo/webhooks/:hookId/deliveries/:deliveryId/redeliver",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      if (req.repoRole !== "OWNER") {
        return res.status(403).json({ error: "Only owners/admins can manage webhooks" });
      }
      const hook = await prisma.webhook.findFirst({
        where: { id: req.params.hookId, repoId: req.repo.id },
      });
      if (!hook) return res.status(404).json({ error: "Webhook not found" });
      const original = await prisma.webhookDelivery.findFirst({
        where: { id: req.params.deliveryId, webhookId: hook.id },
      });
      if (!original) return res.status(404).json({ error: "Delivery not found" });

      const delivery = await deliverWebhook(hook, original.event, original.payload);
      return res.json({ delivery });
    } catch (err) {
      console.error("Redeliver webhook error:", err);
      return res.status(500).json({ error: "Failed to redeliver webhook" });
    }
  }
);

// ==================================================
// CI/CD Workflow Runs & Commit Status Checks
// ==================================================

router.get(
  "/:owner/:repo/runs",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const runs = await prisma.workflowRun.findMany({
        where: { repoId: req.repo.id },
        orderBy: { createdAt: "desc" },
        take: 30,
      });
      const statuses = await prisma.commitStatus.findMany({
        where: { repoId: req.repo.id },
        orderBy: { updatedAt: "desc" },
        take: 40,
      });
      return res.json({ runs, statuses });
    } catch (err) {
      console.error("List workflow runs error:", err);
      return res.status(500).json({ error: "Failed to load CI runs" });
    }
  }
);

router.post(
  "/:owner/:repo/runs",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      const branch = String(req.body.branch || req.repo.defaultBranch || "main").trim();
      const ns = req.repo.org?.slug || req.repo.owner.username;
      let commitHash = req.body.commitHash || null;

      if (!commitHash && hasGitRepo(ns, req.repo.slug)) {
        commitHash = await resolveGitRef(getGitRepoPath(ns, req.repo.slug), `refs/heads/${branch}`);
      }
      if (!commitHash) {
        const dbBranch = await prisma.branch.findFirst({
          where: { repoId: req.repo.id, name: branch },
        });
        commitHash = dbBranch?.commitHash || null;
      }
      if (!commitHash) {
        return res.status(400).json({ error: `Branch '${branch}' has no commits yet` });
      }

      const run = await triggerBuiltInWorkflowRun({
        repository: req.repo,
        branch,
        commitHash,
        trigger: "manual",
      });
      return res.status(201).json({ run });
    } catch (err) {
      console.error("Trigger workflow run error:", err);
      return res.status(500).json({ error: "Failed to trigger workflow run" });
    }
  }
);

router.get(
  "/:owner/:repo/statuses/:hash",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const statuses = await prisma.commitStatus.findMany({
        where: { repoId: req.repo.id, commitHash: { startsWith: req.params.hash } },
        orderBy: { updatedAt: "desc" },
      });
      return res.json({ statuses });
    } catch (err) {
      console.error("Get commit statuses error:", err);
      return res.status(500).json({ error: "Failed to load statuses" });
    }
  }
);

router.post(
  "/:owner/:repo/statuses/:hash",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      const commitHash = req.params.hash;
      if (!isValidGitHash(commitHash)) {
        return res.status(400).json({ error: "Invalid commit hash" });
      }
      const context = String(req.body.context || "external/ci").trim().slice(0, 80);
      const state = ["pending", "success", "failure", "error"].includes(req.body.state)
        ? req.body.state
        : null;
      if (!state) {
        return res.status(400).json({ error: "State must be pending, success, failure, or error" });
      }

      const ns = req.repo.org?.slug || req.repo.owner.username;
      const status = await setCommitStatus({
        repoId: req.repo.id,
        owner: ns,
        slug: req.repo.slug,
        commitHash,
        context,
        state,
        description: String(req.body.description || "").slice(0, 200),
        targetUrl: req.body.targetUrl ? String(req.body.targetUrl).slice(0, 400) : null,
      });
      return res.status(201).json({ status });
    } catch (err) {
      console.error("Set commit status error:", err);
      return res.status(500).json({ error: "Failed to update commit status" });
    }
  }
);

export default router;
