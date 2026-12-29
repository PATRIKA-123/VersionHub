import { prisma } from "./prisma.js";
import {
  commitFileToGitBranch,
  createGitBranch,
  ensureBareGitRepo,
  getGitRepoPath,
  hasGitRepo,
  resolveGitRef,
  syncGitRepoToDb,
} from "./git.js";

const DEMO_OWNER = "versionhub-demo";
const DEMO_EMAIL = "demo-showcase@versionhub.local";
const DEMO_SLUG = "starter-api";

const DEMO_MAIN_FILES = [
  {
    path: "README.md",
    message: "Initial commit: add starter-api README",
    content: `# starter-api

Public showcase repository running live on **VersionHub**.

- Browse commits, diffs, and branches right in the web UI
- Open **Pull Requests #1** to inspect a real multi-file Git diff & Merge Room
- Try **Code Search** (search for \`rateLimit\` or \`healthcheck\`)
- Sign in (or continue with Google) to fork, open issues, or try the live Monaco + Yjs editor
`,
  },
  {
    path: "package.json",
    message: "Add package manifest and health script",
    content: JSON.stringify(
      {
        name: "starter-api",
        version: "1.0.0",
        type: "module",
        scripts: {
          start: "node src/server.js",
        },
      },
      null,
      2
    ) + "\n",
  },
  {
    path: "src/server.js",
    message: "Add HTTP server with healthcheck route",
    content: `import http from "node:http";

const PORT = Number(process.env.PORT) || 3000;

export function healthcheck() {
  return { status: "ok", service: "starter-api", uptime: Math.round(process.uptime()) };
}

const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(healthcheck()));
    return;
  }
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ message: "Welcome to starter-api on VersionHub" }));
});

server.listen(PORT, () => {
  console.log(\`starter-api listening on :\${PORT}\`);
});
`,
  },
  {
    path: ".versionhub/workflows/ci.yml",
    message: "Add VersionHub CI workflow metadata",
    content: `name: Built-in Integrity & Syntax Checks
on: [push, pull_request]
jobs:
  verify:
    steps:
      - name: Git object integrity (fsck)
      - name: Conflict marker scan
      - name: JSON manifest syntax check
`,
  },
];

const DEMO_FEATURE_FILE = {
  branch: "feat/rate-limiter",
  path: "src/rateLimit.js",
  message: "feat: add lightweight request rate limiter helper",
  content: `const hits = new Map();

export function allowRequest(key, limit = 60, windowMs = 60_000) {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || now >= entry.resetAt) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}
`,
};

/**
 * Ensures a public showcase repository exists both in PostgreSQL and in bare Git
 * storage on disk. Safe and idempotent — re-populates bare Git storage if Render's
 * ephemeral disk was reset on restart/wake-up.
 */
export async function seedDemoRepoIfMissing() {
  const demoUser = await prisma.user.upsert({
    where: { username: DEMO_OWNER },
    update: {},
    create: {
      username: DEMO_OWNER,
      email: DEMO_EMAIL,
      passwordHash: null, // Read-only showcase owner; cannot be logged into with a password
      displayName: "VersionHub Showcase",
      bio: "Public showcase repositories maintained automatically for live demos.",
      techStack: ["Node.js", "React", "Git", "PostgreSQL", "Socket.IO"],
      emailVerifiedAt: new Date(),
    },
  });

  const repo = await prisma.repository.upsert({
    where: { ownerId_slug: { ownerId: demoUser.id, slug: DEMO_SLUG } },
    update: { isPublic: true },
    create: {
      ownerId: demoUser.id,
      name: DEMO_SLUG,
      slug: DEMO_SLUG,
      description:
        "Live showcase API repo — explore real Git commits, PR diffs, CI checks, code search, and the collaborative editor.",
      isPublic: true,
      defaultBranch: "main",
      nextReviewNumber: 2,
      branches: { create: [{ name: "main" }] },
    },
    include: { owner: { select: { id: true, username: true } } },
  });

  const gitDir = getGitRepoPath(DEMO_OWNER, DEMO_SLUG);
  const existingMainHash = hasGitRepo(DEMO_OWNER, DEMO_SLUG)
    ? await resolveGitRef(gitDir, "refs/heads/main")
    : null;
  const existingFeatureHash = existingMainHash
    ? await resolveGitRef(gitDir, `refs/heads/${DEMO_FEATURE_FILE.branch}`)
    : null;

  let mainHash = existingMainHash;
  let featureHash = existingFeatureHash;

  if (!mainHash || !featureHash) {
    const initializedDir = await ensureBareGitRepo(DEMO_OWNER, DEMO_SLUG, "main");
    const author = {
      authorName: "VersionHub Showcase",
      authorEmail: DEMO_EMAIL,
    };

    if (!mainHash) {
      for (const file of DEMO_MAIN_FILES) {
        const res = await commitFileToGitBranch(initializedDir, {
          branch: "main",
          filePath: file.path,
          content: file.content,
          message: file.message,
          ...author,
        });
        mainHash = res.commitHash;
      }
    }

    if (!featureHash) {
      await createGitBranch(initializedDir, DEMO_FEATURE_FILE.branch, "main");
      const res = await commitFileToGitBranch(initializedDir, {
        branch: DEMO_FEATURE_FILE.branch,
        filePath: DEMO_FEATURE_FILE.path,
        content: DEMO_FEATURE_FILE.content,
        message: DEMO_FEATURE_FILE.message,
        ...author,
      });
      featureHash = res.commitHash;
    }

    await syncGitRepoToDb(prisma, repo, demoUser.id);
    console.log(`[demo-seed] Restored bare Git storage for ${DEMO_OWNER}/${DEMO_SLUG}`);
  }

  // Ensure PR #1 points to current main/feature commit hashes
  const existingPr = await prisma.review.findFirst({
    where: { repoId: repo.id, number: 1 },
  });
  if (!existingPr) {
    await prisma.review.create({
      data: {
        number: 1,
        repoId: repo.id,
        sourceRepoId: repo.id,
        authorId: demoUser.id,
        title: "Add lightweight rate limiter helper",
        description:
          "Introduces an in-memory per-key rate limiter helper under `src/rateLimit.js`. Open **Files changed** to inspect the diff or leave an inline comment.",
        sourceBranch: DEMO_FEATURE_FILE.branch,
        targetBranch: "main",
        baseCommitHash: mainHash,
        headCommitHash: featureHash,
        status: "OPEN",
      },
    });
  } else if (
    existingPr.status === "OPEN" &&
    (existingPr.baseCommitHash !== mainHash || existingPr.headCommitHash !== featureHash)
  ) {
    await prisma.review.update({
      where: { id: existingPr.id },
      data: { baseCommitHash: mainHash, headCommitHash: featureHash },
    });
  }

  const issueCount = await prisma.issue.count({ where: { repoId: repo.id } });
  if (issueCount === 0) {
    await prisma.issue.create({
      data: {
        repoId: repo.id,
        authorId: demoUser.id,
        title: "Add graceful shutdown handling for SIGTERM",
        body: "Close active HTTP connections cleanly when the host sends SIGTERM during a redeploy.",
        labels: ["enhancement", "good first issue"],
        status: "OPEN",
      },
    });
  }

  const discussionCount = await prisma.discussion.count({ where: { repoId: repo.id } });
  if (discussionCount === 0) {
    await prisma.discussion.create({
      data: {
        repoId: repo.id,
        authorId: demoUser.id,
        category: "General",
        title: "Welcome to the VersionHub live showcase",
        body: "Sign up or use Google Sign-In to fork this repository, push over Git Smart HTTP, open pull requests, and collaborate in real time with Monaco + Yjs.",
        pinned: true,
      },
    });
  }

  if (mainHash) {
    const existingRun = await prisma.workflowRun.findFirst({
      where: { repoId: repo.id, commitHash: mainHash },
    });
    if (!existingRun) {
      const now = new Date();
      await prisma.workflowRun.create({
        data: {
          repoId: repo.id,
          commitHash: mainHash,
          branch: "main",
          name: "VersionHub Built-in Checks",
          status: "success",
          trigger: "push",
          steps: [
            { name: "Git object integrity (fsck)", status: "success" },
            { name: "Conflict marker scan", status: "success" },
            { name: "JSON manifest syntax check", status: "success" },
            { name: "Discover .versionhub/workflows", status: "success" },
          ],
          logs: `[OK] git fsck verified showcase repository\n[OK] No merge conflict markers found\n[OK] Validated package.json\n[INFO] Found 1 workflow file: ci.yml\nFinished with status: SUCCESS\n`,
          startedAt: now,
          finishedAt: now,
        },
      });
    }

    await prisma.commitStatus.upsert({
      where: {
        repoId_commitHash_context: {
          repoId: repo.id,
          commitHash: mainHash,
          context: "versionhub/ci",
        },
      },
      update: {
        state: "success",
        description: "All built-in checks passed",
        targetUrl: `/${DEMO_OWNER}/${DEMO_SLUG}/actions`,
      },
      create: {
        repoId: repo.id,
        commitHash: mainHash,
        context: "versionhub/ci",
        state: "success",
        description: "All built-in checks passed",
        targetUrl: `/${DEMO_OWNER}/${DEMO_SLUG}/actions`,
      },
    });
  }
}
