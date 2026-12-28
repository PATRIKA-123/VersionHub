import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawn } from "node:child_process";
import { prisma } from "../lib/prisma.js";
import { PORT, publicUserSelect } from "../lib/config.js";
import {
  ensureBareGitRepo,
  getGitRepoPath,
  resolveGitRef,
  syncGitRepoToDb,
} from "../lib/git.js";
import { getMatchingProtectionRules, triggerBuiltInWorkflowRun } from "../lib/ci.js";
import { dispatchRepoWebhooks } from "../lib/webhooks.js";
import { emitRepoEvent } from "../lib/realtime.js";

const router = express.Router();
const ALLOWED_SERVICES = new Set(["git-upload-pack", "git-receive-pack"]);
const INTERNAL_HOOK_SECRET = crypto.randomBytes(24).toString("hex");
const ZERO_OID = "0000000000000000000000000000000000000000";

function pktLine(str) {
  const len = (Buffer.byteLength(str, "utf8") + 4).toString(16).padStart(4, "0");
  return Buffer.from(len + str, "utf8");
}

function sendBasicChallenge(res, message = "Authentication required") {
  res.setHeader("WWW-Authenticate", 'Basic realm="VersionHub Git"');
  return res.status(401).send(message);
}

function injectSymrefIfMissing(advBuffer, defaultBranch) {
  if (!defaultBranch || !advBuffer || advBuffer.length < 4) return advBuffer;
  const text = advBuffer.toString("utf8");
  if (text.includes("symref=HEAD:")) return advBuffer;

  const firstLen = Number.parseInt(text.slice(0, 4), 16);
  if (!Number.isFinite(firstLen) || firstLen <= 4 || firstLen > advBuffer.length) {
    return advBuffer;
  }

  const firstLine = advBuffer.subarray(4, firstLen);
  const rest = advBuffer.subarray(firstLen);
  const nulIdx = firstLine.indexOf(0);
  if (nulIdx === -1) return advBuffer;

  const refPart = firstLine.subarray(0, nulIdx);
  const capsPart = firstLine.subarray(nulIdx + 1).toString("utf8");
  const hasNewline = capsPart.endsWith("\n");
  const cleanCaps = hasNewline ? capsPart.slice(0, -1) : capsPart;
  const updatedCaps = `${cleanCaps} symref=HEAD:refs/heads/${defaultBranch}${hasNewline ? "\n" : ""}`;
  const updatedFirstPayload = Buffer.concat([refPart, Buffer.from([0]), Buffer.from(updatedCaps, "utf8")]);
  const lenHex = (updatedFirstPayload.length + 4).toString(16).padStart(4, "0");

  return Buffer.concat([Buffer.from(lenHex, "utf8"), updatedFirstPayload, rest]);
}

function installPreReceiveHook(repoDir) {
  const hookPath = path.join(repoDir, "hooks", "pre-receive");
  const script = `#!/bin/sh
if [ -z "$VH_HOOK_URL" ] || [ -z "$VH_HOOK_SECRET" ]; then
  exit 0
fi
node -e '
const fs = require("node:fs");
const input = fs.readFileSync(0, "utf8").trim();
if (!input) process.exit(0);
const updates = input.split(/\\r?\\n/).filter(Boolean).map(line => {
  const [oldRev, newRev, refName] = line.split(/\\s+/);
  return { oldRev, newRev, refName };
});
fetch(process.env.VH_HOOK_URL, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-VH-Hook-Secret": process.env.VH_HOOK_SECRET,
  },
  body: JSON.stringify({ repoId: process.env.VH_REPO_ID, updates }),
}).then(async (res) => {
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    console.error("VersionHub pre-receive rejected push:", data.error || res.statusText);
    process.exit(1);
  }
  process.exit(0);
}).catch((err) => {
  console.error("VersionHub pre-receive error:", err.message);
  process.exit(1);
});
'
`;
  fs.mkdirSync(path.dirname(hookPath), { recursive: true });
  fs.writeFileSync(hookPath, script, { mode: 0o755 });
}

// Internal endpoint called by Git pre-receive hook to enforce branch protection rules
router.post("/api/internal/pre-receive", async (req, res) => {
  if (req.headers["x-vh-hook-secret"] !== INTERNAL_HOOK_SECRET) {
    return res.status(403).json({ error: "Forbidden" });
  }
  try {
    const { repoId, updates } = req.body || {};
    if (!repoId || !Array.isArray(updates)) return res.json({ ok: true });

    const repo = await prisma.repository.findUnique({
      where: { id: repoId },
      include: { owner: true, org: true },
    });
    if (!repo) return res.json({ ok: true });
    const ns = repo.org?.slug || repo.owner.username;
    const gitDir = getGitRepoPath(ns, repo.slug);

    for (const u of updates) {
      if (!u?.refName?.startsWith("refs/heads/")) continue;
      const branch = u.refName.slice("refs/heads/".length);
      const rules = await getMatchingProtectionRules(repoId, branch);
      if (rules.length === 0) continue;

      const isDelete = u.newRev === ZERO_OID;
      const isCreate = u.oldRev === ZERO_OID;

      if (isDelete && rules.some((r) => !r.allowDeletion)) {
        return res.status(403).json({ error: `Deleting protected branch '${branch}' is blocked.` });
      }
      if (!isDelete && rules.some((r) => r.requirePr)) {
        return res.status(403).json({
          error: `Direct pushes to protected branch '${branch}' require a pull request.`,
        });
      }
      if (!isDelete && !isCreate && rules.some((r) => !r.allowForcePush)) {
        const isFf = await new Promise((resolve) => {
          const chk = spawn("git", ["-C", gitDir, "merge-base", "--is-ancestor", u.oldRev, u.newRev]);
          chk.on("close", (code) => resolve(code === 0));
          chk.on("error", () => resolve(false));
        });
        if (!isFf) {
          return res.status(403).json({
            error: `Force-push to protected branch '${branch}' is not allowed.`,
          });
        }
      }
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error("pre-receive check error:", err);
    return res.status(500).json({ error: "Pre-receive validation failed" });
  }
});

async function resolveGitUser(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return { user: null, scopes: [] };

  let rawToken = "";
  if (authHeader.startsWith("Bearer ")) {
    rawToken = authHeader.slice(7).trim();
  } else if (authHeader.startsWith("Basic ")) {
    const decoded = Buffer.from(authHeader.slice(6).trim(), "base64").toString("utf8");
    const sepIdx = decoded.indexOf(":");
    const usernamePart = sepIdx === -1 ? decoded : decoded.slice(0, sepIdx);
    const passwordPart = sepIdx === -1 ? "" : decoded.slice(sepIdx + 1);
    rawToken = (passwordPart || usernamePart).trim();
  } else {
    return { error: "Unsupported authorization scheme" };
  }

  if (!rawToken) return { error: "Missing access token" };

  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const accessToken = await prisma.accessToken.findUnique({
    where: { tokenHash },
    include: { user: { select: publicUserSelect } },
  });

  if (!accessToken) return { error: "Invalid Personal Access Token" };
  if (accessToken.expiresAt && new Date(accessToken.expiresAt) < new Date()) {
    return { error: "Personal Access Token has expired" };
  }

  setImmediate(() => {
    prisma.accessToken
      .update({ where: { id: accessToken.id }, data: { lastUsedAt: new Date() } })
      .catch(() => {});
  });

  return {
    user: accessToken.user,
    scopes: accessToken.scopes?.length ? accessToken.scopes : ["repo:read", "repo:write"],
  };
}

async function authorizeGitRequest(req, res, service) {
  const owner = req.params.owner;
  const repoParam = req.params.repo.replace(/\.git$/i, "");

  const repository = await prisma.repository.findFirst({
    where: {
      slug: { equals: repoParam, mode: "insensitive" },
      OR: [
        { orgId: null, owner: { username: { equals: owner, mode: "insensitive" } } },
        { org: { slug: { equals: owner, mode: "insensitive" } } },
      ],
    },
    include: {
      owner: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
      org: {
        select: {
          id: true,
          slug: true,
          members: { select: { userId: true, role: true } },
        },
      },
      collaborators: { select: { userId: true, role: true } },
    },
  });

  if (!repository) {
    res.status(404).send("Repository not found");
    return null;
  }

  const auth = await resolveGitUser(req);
  if (auth.error) {
    sendBasicChallenge(res, auth.error);
    return null;
  }

  const user = auth.user;
  const scopes = auth.scopes || [];
  const orgRole = user
    ? repository.org?.members?.find((m) => m.userId === user.id)?.role || null
    : null;
  const isOwner = Boolean(
    user && (repository.ownerId === user.id || orgRole === "OWNER" || orgRole === "ADMIN")
  );
  const collabRole = user
    ? repository.collaborators.find((c) => c.userId === user.id)?.role || null
    : null;

  if (service === "git-receive-pack") {
    if (!user) {
      sendBasicChallenge(res, "Use your VersionHub Personal Access Token as password");
      return null;
    }
    if (!scopes.includes("repo:write")) {
      res.status(403).send("Personal Access Token is missing 'repo:write' scope");
      return null;
    }
    if (!isOwner && collabRole !== "WRITE" && orgRole !== "MEMBER") {
      res.status(403).send("Write permission required to push");
      return null;
    }
  } else {
    if (user && !scopes.includes("repo:read")) {
      res.status(403).send("Personal Access Token is missing 'repo:read' scope");
      return null;
    }
    if (
      !repository.isPublic &&
      !isOwner &&
      collabRole !== "READ" &&
      collabRole !== "WRITE" &&
      !orgRole
    ) {
      if (!user) {
        sendBasicChallenge(res, "Private repository — authenticate with your PAT");
      } else {
        res.status(403).send("Access denied to private repository");
      }
      return null;
    }
  }

  const ns = repository.org?.slug || repository.owner.username;
  const repoDir = await ensureBareGitRepo(ns, repository.slug, repository.defaultBranch || "main");
  installPreReceiveHook(repoDir);

  return { repository, repoDir, user, ns };
}

function getGitSubcommand(service) {
  return service === "git-receive-pack" ? "receive-pack" : "upload-pack";
}

router.get("/:owner/:repo.git/info/refs", async (req, res) => {
  const service = String(req.query.service || "");
  if (!ALLOWED_SERVICES.has(service)) {
    return res.status(403).send("Only Smart HTTP Git services are enabled");
  }

  try {
    const ctx = await authorizeGitRequest(req, res, service);
    if (!ctx) return;

    res.setHeader("Content-Type", `application/x-${service}-advertisement`);
    res.setHeader("Cache-Control", "no-cache, max-age=0, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.write(pktLine(`# service=${service}\n`));
    res.write("0000");

    const child = spawn(
      "git",
      [getGitSubcommand(service), "--stateless-rpc", "--advertise-refs", ctx.repoDir],
      { stdio: ["ignore", "pipe", "pipe"] }
    );

    if (service === "git-upload-pack") {
      const chunks = [];
      child.stdout.on("data", (chunk) => chunks.push(chunk));
      child.stdout.on("end", () => {
        const raw = Buffer.concat(chunks);
        res.end(injectSymrefIfMissing(raw, ctx.repository.defaultBranch || "main"));
      });
    } else {
      child.stdout.pipe(res);
    }

    child.stderr.on("data", (chunk) => {
      console.error(`[git info/refs ${service}]`, chunk.toString());
    });
    child.on("error", (err) => {
      console.error("Git info/refs spawn error:", err);
      if (!res.headersSent) res.status(500).send("Git error");
      else res.end();
    });
  } catch (err) {
    console.error("Git info/refs error:", err);
    if (!res.headersSent) return res.status(500).send("Git transport error");
    res.end();
  }
});

router.post("/:owner/:repo.git/git-upload-pack", async (req, res) => {
  await handleStatelessRpc(req, res, "git-upload-pack");
});

router.post("/:owner/:repo.git/git-receive-pack", async (req, res) => {
  await handleStatelessRpc(req, res, "git-receive-pack");
});

async function handleStatelessRpc(req, res, service) {
  try {
    const ctx = await authorizeGitRequest(req, res, service);
    if (!ctx) return;

    res.setHeader("Content-Type", `application/x-${service}-result`);
    res.setHeader("Cache-Control", "no-cache, max-age=0, must-revalidate");
    res.setHeader("Pragma", "no-cache");

    const env =
      service === "git-receive-pack"
        ? {
            ...process.env,
            VH_HOOK_URL: `http://127.0.0.1:${PORT}/api/internal/pre-receive`,
            VH_HOOK_SECRET: INTERNAL_HOOK_SECRET,
            VH_REPO_ID: ctx.repository.id,
          }
        : process.env;

    const child = spawn(
      "git",
      [getGitSubcommand(service), "--stateless-rpc", ctx.repoDir],
      { stdio: ["pipe", "pipe", "pipe"], env }
    );

    const encoding = (req.headers["content-encoding"] || "").toLowerCase();
    const inputStream = encoding === "gzip" ? req.pipe(zlib.createGunzip()) : req;

    inputStream.on("error", (err) => {
      console.error("Git request stream error:", err);
      child.kill();
    });
    child.stdin.on("error", () => {});

    inputStream.pipe(child.stdin);
    child.stdout.pipe(res);
    child.stderr.on("data", (chunk) => {
      console.error(`[git ${service}]`, chunk.toString());
    });

    child.on("close", async (code) => {
      if (service === "git-receive-pack" && code === 0) {
        try {
          const synced = await syncGitRepoToDb(
            prisma,
            { ...ctx.repository, owner: { username: ctx.ns } },
            ctx.user?.id || ctx.repository.ownerId
          );
          emitRepoEvent(ctx.ns, ctx.repository.slug, "repo:push", {
            repoId: ctx.repository.id,
            owner: ctx.ns,
            repo: ctx.repository.slug,
            actor: ctx.user?.username || ctx.ns,
            branches: synced.branches,
            syncedCommits: synced.syncedCommits,
            pushedAt: new Date().toISOString(),
          });
          dispatchRepoWebhooks(ctx.repository.id, "push", {
            repository: `${ctx.ns}/${ctx.repository.slug}`,
            actor: ctx.user?.username || ctx.ns,
            branches: synced.branches,
          });
          const defaultBr = ctx.repository.defaultBranch || "main";
          const headHash = await resolveGitRef(ctx.repoDir, `refs/heads/${defaultBr}`);
          if (headHash) {
            triggerBuiltInWorkflowRun({
              repository: ctx.repository,
              branch: defaultBr,
              commitHash: headHash,
              trigger: "push",
            }).catch(() => {});
          }
        } catch (syncErr) {
          console.error("Post-receive DB sync error:", syncErr);
        }
      }
    });

    child.on("error", (err) => {
      console.error(`Git ${service} spawn error:`, err);
      if (!res.headersSent) res.status(500).send("Git RPC error");
      else res.end();
    });
  } catch (err) {
    console.error(`Git ${service} error:`, err);
    if (!res.headersSent) return res.status(500).send("Git transport error");
    res.end();
  }
}

export function getCloneUrlForRepo(req, owner, slug) {
  return `${req.protocol}://${req.get("host")}/${owner}/${slug}.git`;
}

export { getGitRepoPath };
export default router;
