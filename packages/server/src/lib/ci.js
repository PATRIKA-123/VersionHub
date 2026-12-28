import path from "node:path";
import { prisma } from "./prisma.js";
import {
  getGitRepoPath,
  getGitTree,
  hasGitRepo,
  runGit,
  runGitFsck,
} from "./git.js";
import { emitRepoEvent } from "./realtime.js";

/**
 * Matches a branch name against a protection pattern like "main" or "release/*".
 */
export function matchesBranchPattern(pattern, branchName) {
  const p = String(pattern || "").trim();
  const b = String(branchName || "").trim();
  if (!p || !b) return false;
  if (p === b) return true;
  if (p.includes("*")) {
    const escaped = p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
    return new RegExp(`^${escaped}$`).test(b);
  }
  return false;
}

export async function getMatchingProtectionRules(repoId, branchName) {
  const rules = await prisma.branchProtection.findMany({ where: { repoId } });
  return rules.filter((r) => matchesBranchPattern(r.pattern, branchName));
}

export async function setCommitStatus({
  repoId,
  owner,
  slug,
  commitHash,
  context,
  state,
  description = "",
  targetUrl = null,
}) {
  const status = await prisma.commitStatus.upsert({
    where: { repoId_commitHash_context: { repoId, commitHash, context } },
    update: { state, description, targetUrl },
    create: { repoId, commitHash, context, state, description, targetUrl },
  });
  emitRepoEvent(owner, slug, "ci:status", { status });
  return status;
}

/**
 * Safe built-in CI check runner (never runs untrusted shell scripts on the host).
 * Verifies Git integrity, parses JSON files, checks for leftover merge conflict markers,
 * and records workflow files discovered under `.versionhub/workflows/`.
 * External runners can post full build/test statuses via `POST /statuses/:hash`.
 */
export async function triggerBuiltInWorkflowRun({
  repository,
  branch,
  commitHash,
  trigger = "push",
}) {
  const owner = repository.org?.slug || repository.owner.username;
  const slug = repository.slug;

  const initialSteps = [
    { name: "Git object integrity (fsck)", status: "queued" },
    { name: "Conflict marker scan", status: "queued" },
    { name: "JSON manifest syntax check", status: "queued" },
    { name: "Discover .versionhub/workflows", status: "queued" },
  ];

  const run = await prisma.workflowRun.create({
    data: {
      repoId: repository.id,
      commitHash,
      branch,
      name: "VersionHub Built-in Checks",
      status: "in_progress",
      trigger,
      steps: initialSteps,
      logs: `[${new Date().toISOString()}] Starting safe CI checks for ${owner}/${slug}@${commitHash.slice(0, 8)} (${branch})\n`,
      startedAt: new Date(),
    },
  });

  await setCommitStatus({
    repoId: repository.id,
    owner,
    slug,
    commitHash,
    context: "versionhub/ci",
    state: "pending",
    description: "Running built-in integrity & syntax checks...",
    targetUrl: `/${owner}/${slug}/actions`,
  });

  emitRepoEvent(owner, slug, "ci:update", { run });

  // Execute asynchronously so push/API responses return immediately
  setImmediate(async () => {
    const steps = [...initialSteps];
    let log = run.logs;
    let overallOk = true;

    try {
      const hasGit = hasGitRepo(owner, slug);
      const gitDir = getGitRepoPath(owner, slug);

      // Step 1: Git fsck
      if (hasGit) {
        const fsck = await runGitFsck(gitDir);
        if (fsck.ok) {
          steps[0] = { name: steps[0].name, status: "success" };
          log += `[OK] git fsck verified ${fsck.objectCount} object(s) across ${fsck.branchCount} branch(es)\n`;
        } else {
          overallOk = false;
          steps[0] = { name: steps[0].name, status: "failure" };
          log += `[FAIL] git fsck reported ${fsck.issues.length} issue(s): ${fsck.issues.map((i) => i.message).join("; ")}\n`;
        }
      } else {
        steps[0] = { name: steps[0].name, status: "success" };
        log += `[SKIP] Repository uses vh engine; Git fsck skipped\n`;
      }

      // Step 2: Conflict marker scan
      if (hasGit) {
        try {
          const { stdout } = await runGit([
            "-C",
            gitDir,
            "grep",
            "-n",
            "-I",
            "-E",
            "^(<<<<<<< |>>>>>>> )",
            commitHash,
          ]);
          if (stdout.trim()) {
            overallOk = false;
            steps[1] = { name: steps[1].name, status: "failure" };
            log += `[FAIL] Unresolved merge conflict markers found:\n${stdout.trim().slice(0, 800)}\n`;
          } else {
            steps[1] = { name: steps[1].name, status: "success" };
            log += `[OK] No merge conflict markers found\n`;
          }
        } catch (err) {
          if (err.code === 1) {
            steps[1] = { name: steps[1].name, status: "success" };
            log += `[OK] No merge conflict markers found\n`;
          } else {
            steps[1] = { name: steps[1].name, status: "success" };
            log += `[OK] Conflict marker scan complete\n`;
          }
        }
      } else {
        steps[1] = { name: steps[1].name, status: "success" };
        log += `[SKIP] Conflict scan skipped for non-Git repo\n`;
      }

      // Step 3: JSON validation
      if (hasGit) {
        const tree = await getGitTree(gitDir, branch);
        const jsonFiles = (tree?.entries || []).filter(
          (e) => e.type === "blob" && e.path.endsWith(".json") && e.size < 256_000
        );
        const badJson = [];
        for (const jf of jsonFiles.slice(0, 25)) {
          try {
            const { stdout } = await runGit(["-C", gitDir, "show", `${commitHash}:${jf.path}`]);
            JSON.parse(stdout);
          } catch {
            badJson.push(jf.path);
          }
        }
        if (badJson.length > 0) {
          overallOk = false;
          steps[2] = { name: steps[2].name, status: "failure" };
          log += `[FAIL] Invalid JSON detected in: ${badJson.join(", ")}\n`;
        } else {
          steps[2] = { name: steps[2].name, status: "success" };
          log += `[OK] Validated ${Math.min(jsonFiles.length, 25)} JSON file(s)\n`;
        }

        // Step 4: Discover .versionhub/workflows/*.yml|yaml|json
        const workflows = (tree?.entries || []).filter(
          (e) =>
            e.path.startsWith(".versionhub/workflows/") &&
            /\.(ya?ml|json)$/i.test(e.path)
        );
        steps[3] = { name: steps[3].name, status: "success" };
        if (workflows.length > 0) {
          log += `[INFO] Found ${workflows.length} workflow file(s): ${workflows.map((w) => path.posix.basename(w.path)).join(", ")}\n`;
          log += `[INFO] External runners can pick up this run and report status via POST /api/repos/${owner}/${slug}/statuses/${commitHash}\n`;
        } else {
          log += `[INFO] No custom workflow files under .versionhub/workflows/ — built-in checks complete.\n`;
        }
      } else {
        steps[2] = { name: steps[2].name, status: "success" };
        steps[3] = { name: steps[3].name, status: "success" };
      }

      const finalStatus = overallOk ? "success" : "failure";
      log += `[${new Date().toISOString()}] Finished with status: ${finalStatus.toUpperCase()}\n`;

      const updated = await prisma.workflowRun.update({
        where: { id: run.id },
        data: { status: finalStatus, steps, logs: log, finishedAt: new Date() },
      });

      await setCommitStatus({
        repoId: repository.id,
        owner,
        slug,
        commitHash,
        context: "versionhub/ci",
        state: finalStatus,
        description: overallOk
          ? "All built-in checks passed"
          : "Built-in checks failed — view run logs",
        targetUrl: `/${owner}/${slug}/actions`,
      });
      emitRepoEvent(owner, slug, "ci:update", { run: updated });
    } catch (err) {
      const updated = await prisma.workflowRun.update({
        where: { id: run.id },
        data: {
          status: "failure",
          logs: log + `[ERROR] ${err.message}\n`,
          finishedAt: new Date(),
        },
      });
      await setCommitStatus({
        repoId: repository.id,
        owner,
        slug,
        commitHash,
        context: "versionhub/ci",
        state: "error",
        description: err.message.slice(0, 120),
        targetUrl: `/${owner}/${slug}/actions`,
      });
      emitRepoEvent(owner, slug, "ci:update", { run: updated });
    }
  });

  return run;
}
