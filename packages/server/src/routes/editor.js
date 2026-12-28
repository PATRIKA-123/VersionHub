import express from "express";
import { prisma } from "../lib/prisma.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { requireRepoAccess } from "../middleware/repoAccess.js";
import {
  commitFileToGitBranch,
  ensureBareGitRepo,
  getGitRepoPath,
  hasGitRepo,
  runGit,
  syncGitRepoToDb,
} from "../lib/git.js";
import { getMatchingProtectionRules, triggerBuiltInWorkflowRun } from "../lib/ci.js";
import { dispatchRepoWebhooks } from "../lib/webhooks.js";
import { emitRepoEvent, invalidateEditorDoc } from "../lib/realtime.js";

const router = express.Router();

// GET /api/repos/:owner/:repo/editor/file?branch=main&path=src/index.js
router.get(
  "/:owner/:repo/editor/file",
  optionalAuth,
  requireRepoAccess("READ"),
  async (req, res) => {
    try {
      const branch = String(req.query.branch || req.repo.defaultBranch || "main").trim();
      const filePath = String(req.query.path || "")
        .replace(/\\/g, "/")
        .replace(/^\/+/, "");
      if (!filePath || filePath.includes("..")) {
        return res.status(400).json({ error: "Valid file path is required" });
      }

      const ns = req.repo.org?.slug || req.repo.owner.username;
      let content = "";
      let exists = false;
      if (hasGitRepo(ns, req.repo.slug)) {
        try {
          const { stdout } = await runGit([
            "-C",
            getGitRepoPath(ns, req.repo.slug),
            "show",
            `refs/heads/${branch}:${filePath}`,
          ]);
          content = stdout;
          exists = true;
        } catch {
          content = "";
          exists = false;
        }
      }

      return res.json({ branch, path: filePath, exists, content });
    } catch (err) {
      console.error("Editor read error:", err);
      return res.status(500).json({ error: "Failed to load file for editing" });
    }
  }
);

// POST /api/repos/:owner/:repo/editor/commit — commit edited content straight to bare Git repo
router.post(
  "/:owner/:repo/editor/commit",
  requireAuth,
  requireRepoAccess("WRITE"),
  async (req, res) => {
    try {
      const branch = String(req.body.branch || req.repo.defaultBranch || "main").trim();
      const filePath = String(req.body.path || "").replace(/\\/g, "/").replace(/^\/+/, "");
      const content = String(req.body.content ?? "");
      const message = String(req.body.message || `Update ${filePath}`).trim();

      if (!filePath || filePath.includes("..")) {
        return res.status(400).json({ error: "Valid file path is required" });
      }

      // Enforce branch protection rule (require PR)
      const rules = await getMatchingProtectionRules(req.repo.id, branch);
      if (rules.some((r) => r.requirePr)) {
        return res.status(403).json({
          error: `Branch '${branch}' is protected — create a new branch and open a pull request instead.`,
        });
      }

      const ns = req.repo.org?.slug || req.repo.owner.username;
      const gitDir = await ensureBareGitRepo(ns, req.repo.slug, req.repo.defaultBranch || "main");

      const committed = await commitFileToGitBranch(gitDir, {
        branch,
        filePath,
        content,
        message,
        authorName: req.user.displayName || req.user.username,
        authorEmail: req.user.email || `${req.user.username}@versionhub.local`,
      });

      await syncGitRepoToDb(prisma, { ...req.repo, owner: req.repo.owner }, req.user.id);
      invalidateEditorDoc(req.repo.id, branch, filePath, committed.commitHash);
      emitRepoEvent(ns, req.repo.slug, "repo:push", {
        repoId: req.repo.id,
        owner: ns,
        repo: req.repo.slug,
        actor: req.user.username,
        branch,
        commitHash: committed.commitHash,
        pushedAt: new Date().toISOString(),
      });
      dispatchRepoWebhooks(req.repo.id, "push", {
        repository: `${ns}/${req.repo.slug}`,
        branch,
        commitHash: committed.commitHash,
        actor: req.user.username,
        message: committed.message,
      });
      triggerBuiltInWorkflowRun({
        repository: req.repo,
        branch,
        commitHash: committed.commitHash,
        trigger: "web-edit",
      }).catch(() => {});

      return res.status(201).json(committed);
    } catch (err) {
      console.error("Editor commit error:", err);
      return res.status(500).json({ error: err.message || "Failed to commit file" });
    }
  }
);

export default router;
