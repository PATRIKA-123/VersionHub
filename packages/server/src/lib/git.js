import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { STORAGE_ROOT, isValidBranchName } from "./storage.js";

const execFileAsync = promisify(execFile);

export const GIT_STORAGE_ROOT = path.resolve(STORAGE_ROOT, "git");
const SEGMENT_REGEX = /^[a-zA-Z0-9._-]+$/;
const GIT_HASH_REGEX = /^[a-f0-9]{7,64}$/i;
const FULL_GIT_HASH_REGEX = /^[a-f0-9]{40,64}$/i;

function isInsideDir(baseDir, targetPath) {
  const baseWithSep = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;
  return targetPath.startsWith(baseWithSep);
}

export function isValidGitHash(hash) {
  return typeof hash === "string" && GIT_HASH_REGEX.test(hash.trim());
}

export function getGitRepoPath(owner, repo) {
  if (!owner || !repo) return null;
  const cleanRepo = repo.replace(/\.git$/i, "");
  if (!SEGMENT_REGEX.test(owner) || !SEGMENT_REGEX.test(cleanRepo)) {
    return null;
  }
  const target = path.resolve(
    GIT_STORAGE_ROOT,
    owner.toLowerCase(),
    `${cleanRepo.toLowerCase()}.git`
  );
  return isInsideDir(GIT_STORAGE_ROOT, target) ? target : null;
}

export function hasGitRepo(owner, repo) {
  const dir = getGitRepoPath(owner, repo);
  return Boolean(dir && fs.existsSync(path.join(dir, "HEAD")));
}

export async function runGit(args, options = {}) {
  const { cwd, env, input, maxBuffer = 20 * 1024 * 1024 } = options;
  return new Promise((resolve, reject) => {
    const child = execFile(
      "git",
      args,
      {
        cwd,
        env: env ? { ...process.env, ...env } : process.env,
        maxBuffer,
        encoding: "utf8",
      },
      (error, stdout, stderr) => {
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          return reject(error);
        }
        resolve({ stdout, stderr });
      }
    );
    if (input !== undefined && child.stdin) {
      child.stdin.write(input);
      child.stdin.end();
    }
  });
}

export async function runGitBuffer(args, options = {}) {
  const { cwd, env, maxBuffer = 20 * 1024 * 1024 } = options;
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    env: env ? { ...process.env, ...env } : process.env,
    maxBuffer,
    encoding: "buffer",
  });
  return stdout;
}

export async function ensureBareGitRepo(owner, repo, defaultBranch = "main") {
  const repoDir = getGitRepoPath(owner, repo);
  if (!repoDir) throw new Error("Invalid repository path");
  if (fs.existsSync(path.join(repoDir, "HEAD"))) {
    return repoDir;
  }
  fs.mkdirSync(path.dirname(repoDir), { recursive: true });
  const safeBranch = isValidBranchName(defaultBranch) ? defaultBranch.trim() : "main";
  await runGit(["init", "--bare", `--initial-branch=${safeBranch}`, repoDir]);
  await runGit(["-C", repoDir, "config", "core.quotepath", "false"]);
  await runGit(["-C", repoDir, "config", "receive.denyDeleteCurrent", "true"]);
  return repoDir;
}

export async function setGitHeadBranch(repoDir, defaultBranch) {
  if (!isValidBranchName(defaultBranch)) return;
  await runGit(["-C", repoDir, "symbolic-ref", "HEAD", `refs/heads/${defaultBranch.trim()}`]);
}

export async function forkBareGitRepo(
  srcOwner,
  srcRepo,
  dstOwner,
  dstRepo,
  defaultBranch = "main"
) {
  const dstDir = getGitRepoPath(dstOwner, dstRepo);
  if (!dstDir) throw new Error("Invalid destination repository path");
  if (fs.existsSync(dstDir)) {
    throw new Error("Destination Git storage already exists");
  }

  fs.mkdirSync(path.dirname(dstDir), { recursive: true });

  if (hasGitRepo(srcOwner, srcRepo)) {
    const srcDir = getGitRepoPath(srcOwner, srcRepo);
    await runGit(["clone", "--bare", "--shared", srcDir, dstDir]);
    await runGit(["-C", dstDir, "config", "core.quotepath", "false"]);
    await runGit(["-C", dstDir, "config", "receive.denyDeleteCurrent", "true"]);
    return dstDir;
  }

  return ensureBareGitRepo(dstOwner, dstRepo, defaultBranch);
}

export async function listGitBranches(repoDir) {
  if (!repoDir || !fs.existsSync(path.join(repoDir, "HEAD"))) return [];
  const { stdout } = await runGit([
    "-C",
    repoDir,
    "for-each-ref",
    "--format=%(refname:short)%00%(objectname)%00%(committerdate:iso-strict)",
    "refs/heads",
  ]);
  return stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [name, commitHash, updatedAt] = line.split("\0");
      return {
        name,
        commitHash: commitHash || null,
        updatedAt: updatedAt || null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function resolveGitRef(repoDir, ref) {
  if (!repoDir || !ref) return null;
  try {
    const { stdout } = await runGit(["-C", repoDir, "rev-parse", "--verify", ref]);
    const hash = stdout.trim();
    return FULL_GIT_HASH_REGEX.test(hash) ? hash : null;
  } catch {
    return null;
  }
}

export async function createGitBranch(repoDir, name, fromRef = "HEAD") {
  if (!isValidBranchName(name)) throw new Error("Invalid branch name");
  const commitHash = await resolveGitRef(repoDir, fromRef.startsWith("refs/") ? fromRef : `refs/heads/${fromRef}`);
  const fallback = commitHash || (await resolveGitRef(repoDir, fromRef));
  if (!fallback) {
    throw new Error(`Source branch '${fromRef}' has no commits yet`);
  }
  await runGit(["-C", repoDir, "update-ref", `refs/heads/${name.trim()}`, fallback]);
  return { name: name.trim(), commitHash: fallback };
}

export async function getGitCommits(repoDir, branchOrRange, limit = 100) {
  if (!repoDir || !branchOrRange) return [];
  const format = "%H%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%b%x1e";
  try {
    const { stdout } = await runGit([
      "-C",
      repoDir,
      "log",
      branchOrRange,
      `-n`,
      String(limit),
      `--format=${format}`,
    ]);
    return stdout
      .split("\x1e")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((record) => {
        const [hash, parents, authorName, authorEmail, timestamp, message, body] =
          record.split("\x1f");
        const parentList = (parents || "").trim().split(/\s+/).filter(Boolean);
        return {
          hash,
          parent: parentList[0] || null,
          parents: parentList,
          author: { username: authorName || "unknown", displayName: authorName || "unknown", email: authorEmail || "" },
          message: message || "Commit",
          description: (body || "").trim(),
          timestamp: timestamp || null,
          createdAt: timestamp || null,
          verified: true,
        };
      });
  } catch {
    return [];
  }
}

export async function getGitTree(repoDir, branch) {
  if (!repoDir || !isValidBranchName(branch)) return null;
  const commitHash = await resolveGitRef(repoDir, `refs/heads/${branch.trim()}`);
  if (!commitHash) return null;

  const { stdout } = await runGit([
    "-C",
    repoDir,
    "ls-tree",
    "-r",
    "-l",
    "-z",
    commitHash,
  ]);

  const entries = stdout
    .split("\0")
    .filter(Boolean)
    .map((line) => {
      const tabIdx = line.indexOf("\t");
      if (tabIdx === -1) return null;
      const meta = line.slice(0, tabIdx).trim().split(/\s+/);
      const filePath = line.slice(tabIdx + 1);
      const [, type, hash, sizeStr] = meta;
      return {
        name: path.posix.basename(filePath),
        path: filePath,
        type: type === "tree" ? "tree" : "blob",
        hash,
        size: Number(sizeStr) || 0,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.path.localeCompare(b.path));

  return {
    branch: branch.trim(),
    commitHash,
    entries,
    files: entries,
  };
}

export async function getGitBlob(repoDir, hash) {
  if (!repoDir || !isValidGitHash(hash)) return null;
  try {
    const { stdout: typeOut } = await runGit(["-C", repoDir, "cat-file", "-t", hash]);
    const type = typeOut.trim();
    if (type !== "blob") return null;

    const buffer = await runGitBuffer(["-C", repoDir, "cat-file", "-p", hash]);
    const isBinary = buffer.subarray(0, 8000).includes(0);
    return {
      hash,
      type: "blob",
      size: buffer.length,
      binary: isBinary,
      content: isBinary
        ? `[Binary file — ${buffer.length} bytes]`
        : buffer.toString("utf8"),
    };
  } catch {
    return null;
  }
}

export function parseUnifiedDiff(rawDiff = "") {
  if (!rawDiff || !rawDiff.trim()) {
    return { changedFiles: [], stats: { files: 0, additions: 0, deletions: 0 } };
  }

  const sections = rawDiff.split(/^diff --git /m).filter(Boolean);
  const changedFiles = [];
  let totalAdditions = 0;
  let totalDeletions = 0;

  for (const section of sections) {
    const rawLines = section.split(/\r?\n/);
    const header = rawLines[0] || "";
    const match = header.match(/^a\/(.+?)\s+b\/(.+)$/);
    let oldPath = match ? match[1] : "";
    let newPath = match ? match[2] : "";
    let status = "M";

    if (/^new file mode /m.test(section)) status = "A";
    else if (/^deleted file mode /m.test(section)) status = "D";
    else if (/^rename from /m.test(section)) status = "R";

    let filePath = status === "D" ? oldPath : newPath || oldPath;
    if (!filePath) continue;

    const isBinary = /^Binary files .* differ$/m.test(section);
    const lines = [];
    const patchLines = [];
    let firstHunk = "";
    let additions = 0;
    let deletions = 0;
    let oldNum = 0;
    let newNum = 0;
    let inHunk = false;

    for (let i = 1; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (line.startsWith("@@ ")) {
        inHunk = true;
        if (!firstHunk) firstHunk = line;
        const hMatch = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
        if (hMatch) {
          oldNum = Number.parseInt(hMatch[1], 10);
          newNum = Number.parseInt(hMatch[2], 10);
        }
        lines.push({ type: "hunk", oldNum: null, newNum: null, text: line });
        patchLines.push(line);
        continue;
      }
      if (!inHunk) continue;
      if (line.startsWith("\\ No newline")) continue;

      if (line.startsWith("+")) {
        additions++;
        lines.push({ type: "add", oldNum: null, newNum: newNum++, text: line.slice(1) });
        patchLines.push(line);
      } else if (line.startsWith("-")) {
        deletions++;
        lines.push({ type: "del", oldNum: oldNum++, newNum: null, text: line.slice(1) });
        patchLines.push(line);
      } else if (line.startsWith(" ")) {
        lines.push({ type: "ctx", oldNum: oldNum++, newNum: newNum++, text: line.slice(1) });
        patchLines.push(line);
      }
    }

    if (isBinary && lines.length === 0) {
      lines.push({ type: "ctx", oldNum: null, newNum: null, text: "[Binary file changed]" });
    }

    totalAdditions += additions;
    totalDeletions += deletions;

    changedFiles.push({
      path: filePath,
      status,
      hunk: firstHunk || "",
      additions,
      deletions,
      lines,
      patch: patchLines.join("\n"),
    });
  }

  return {
    changedFiles,
    stats: {
      files: changedFiles.length,
      additions: totalAdditions,
      deletions: totalDeletions,
    },
  };
}

export async function getGitCommitDetails(repoDir, hash) {
  if (!repoDir || !isValidGitHash(hash)) return null;
  try {
    const format = "%H%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%b";
    const { stdout: metaOut } = await runGit([
      "-C",
      repoDir,
      "show",
      "-s",
      `--format=${format}`,
      hash,
    ]);
    const [fullHash, parents, authorName, authorEmail, timestamp, message, body] =
      metaOut.trim().split("\x1f");
    if (!fullHash) return null;

    const parentList = (parents || "").trim().split(/\s+/).filter(Boolean);
    const { stdout: diffOut } = await runGit([
      "-C",
      repoDir,
      "diff-tree",
      "--no-commit-id",
      "-p",
      "-r",
      "-M",
      "--root",
      "--first-parent",
      fullHash,
    ]);

    const { changedFiles, stats } = parseUnifiedDiff(diffOut);
    return {
      commit: {
        hash: fullHash,
        parent: parentList[0] || null,
        parents: parentList,
        message: message || "Commit",
        description: (body || "").trim(),
        author: { username: authorName || "unknown", displayName: authorName || "unknown", email: authorEmail || "" },
        timestamp: timestamp || null,
        createdAt: timestamp || null,
        verified: true,
        stats,
      },
      changedFiles,
    };
  } catch {
    return null;
  }
}

export async function getGitDiffRange(repoDir, baseRef, headRef) {
  try {
    const { stdout } = await runGit([
      "-C",
      repoDir,
      "diff",
      "-M",
      `${baseRef}...${headRef}`,
    ]);
    return parseUnifiedDiff(stdout);
  } catch {
    return { changedFiles: [], stats: { files: 0, additions: 0, deletions: 0 } };
  }
}

export async function fetchBranchToTempRef(targetRepoDir, sourceRepoDir, sourceBranch, tempRef) {
  await runGit([
    "-C",
    targetRepoDir,
    "fetch",
    "--quiet",
    "--force",
    sourceRepoDir,
    `refs/heads/${sourceBranch}:${tempRef}`,
  ]);
  return resolveGitRef(targetRepoDir, tempRef);
}

export async function deleteGitRef(repoDir, ref) {
  try {
    await runGit(["-C", repoDir, "update-ref", "-d", ref]);
  } catch {
    // Ignore missing temp ref
  }
}

export async function checkGitMergeStatus(repoDir, baseRef, headRef) {
  const targetCommit = await resolveGitRef(repoDir, baseRef);
  const headCommit = await resolveGitRef(repoDir, headRef);
  if (!targetCommit || !headCommit) {
    return {
      state: "missing",
      canFastForward: false,
      conflictFiles: [],
      baseCommit: null,
      headCommit,
      targetCommit,
      mergeTree: null,
    };
  }

  if (targetCommit === headCommit) {
    return {
      state: "up_to_date",
      canFastForward: true,
      conflictFiles: [],
      baseCommit: targetCommit,
      headCommit,
      targetCommit,
      mergeTree: null,
    };
  }

  let baseCommit = null;
  try {
    const { stdout } = await runGit(["-C", repoDir, "merge-base", targetCommit, headCommit]);
    baseCommit = stdout.trim() || null;
  } catch {
    baseCommit = null;
  }

  const canFastForward = baseCommit === targetCommit;

  try {
    const { stdout } = await runGit([
      "-C",
      repoDir,
      "merge-tree",
      "--write-tree",
      "--name-only",
      targetCommit,
      headCommit,
    ]);
    const mergeTree = stdout.trim().split(/\r?\n/)[0]?.trim() || null;
    return {
      state: canFastForward ? "fast_forward" : "clean",
      canFastForward,
      conflictFiles: [],
      baseCommit,
      headCommit,
      targetCommit,
      mergeTree,
    };
  } catch (err) {
    const lines = String(err.stdout || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    // First line is the conflicted tree hash; remaining non-empty lines before blank are conflicted paths
    const conflictFiles = lines.slice(1).filter((l) => !l.startsWith("CONFLICT ") && !l.startsWith("Auto-merging "));
    return {
      state: "conflict",
      canFastForward: false,
      conflictFiles: Array.from(new Set(conflictFiles)),
      baseCommit,
      headCommit,
      targetCommit,
      mergeTree: lines[0] || null,
    };
  }
}

export async function executeGitMerge(
  repoDir,
  {
    targetBranch,
    headRef,
    strategy = "merge",
    title,
    description = "",
    authorName = "VersionHub",
    authorEmail = "noreply@versionhub.local",
  }
) {
  const targetRef = `refs/heads/${targetBranch}`;
  const status = await checkGitMergeStatus(repoDir, targetRef, headRef);

  if (status.state === "missing") {
    const err = new Error("Source or target branch commit not found");
    err.status = 404;
    throw err;
  }
  if (status.state === "conflict") {
    const err = new Error(
      `Merge conflict in: ${status.conflictFiles.join(", ") || "one or more files"}`
    );
    err.status = 409;
    err.conflictFiles = status.conflictFiles;
    throw err;
  }
  if (status.state === "up_to_date") {
    return {
      mergeCommitHash: status.headCommit,
      baseCommitHash: status.baseCommit,
      headCommitHash: status.headCommit,
      strategy: "ff",
    };
  }

  let newCommitHash = null;
  const gitEnv = {
    GIT_AUTHOR_NAME: authorName,
    GIT_AUTHOR_EMAIL: authorEmail,
    GIT_COMMITTER_NAME: authorName,
    GIT_COMMITTER_EMAIL: authorEmail,
  };

  if (strategy === "ff") {
    if (!status.canFastForward) {
      const err = new Error(
        "Target branch has advanced. Fast-forward merge is not possible; use 'merge' or 'squash'."
      );
      err.status = 409;
      throw err;
    }
    newCommitHash = status.headCommit;
  } else if (strategy === "squash") {
    const commitMsg = [title, description].filter(Boolean).join("\n\n");
    const { stdout } = await runGit(
      ["-C", repoDir, "commit-tree", status.mergeTree, "-p", status.targetCommit],
      { env: gitEnv, input: commitMsg + "\n" }
    );
    newCommitHash = stdout.trim();
  } else {
    // Default: real 2-parent merge commit (preserves both histories)
    const commitMsg = [title, description].filter(Boolean).join("\n\n");
    const { stdout } = await runGit(
      [
        "-C",
        repoDir,
        "commit-tree",
        status.mergeTree,
        "-p",
        status.targetCommit,
        "-p",
        status.headCommit,
      ],
      { env: gitEnv, input: commitMsg + "\n" }
    );
    newCommitHash = stdout.trim();
  }

  // Compare-and-swap ref update prevents overwriting concurrent pushes
  try {
    await runGit([
      "-C",
      repoDir,
      "update-ref",
      targetRef,
      newCommitHash,
      status.targetCommit,
    ]);
  } catch {
    const err = new Error("Target branch changed during merge. Refresh and try again.");
    err.status = 409;
    throw err;
  }

  return {
    mergeCommitHash: newCommitHash,
    baseCommitHash: status.baseCommit,
    headCommitHash: status.headCommit,
    strategy,
  };
}

export async function runGitFsck(repoDir) {
  if (!repoDir || !fs.existsSync(path.join(repoDir, "HEAD"))) {
    return {
      ok: true,
      engine: "git",
      checkedAt: new Date().toISOString(),
      objectCount: 0,
      verifiedCount: 0,
      branchCount: 0,
      issues: [],
    };
  }

  const [branches, countOut] = await Promise.all([
    listGitBranches(repoDir),
    runGit(["-C", repoDir, "count-objects", "-v"]).then((r) => r.stdout).catch(() => ""),
  ]);

  const metrics = Object.fromEntries(
    countOut
      .split(/\r?\n/)
      .map((l) => l.split(":"))
      .filter((p) => p.length === 2)
      .map(([k, v]) => [k.trim(), Number.parseInt(v.trim(), 10) || 0])
  );
  const objectCount = (metrics.count || 0) + (metrics["in-pack"] || 0);

  let issues = [];
  try {
    const { stdout, stderr } = await runGit(["-C", repoDir, "fsck", "--full", "--no-progress"]);
    const raw = `${stdout}\n${stderr}`
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("dangling "));
    issues = raw.map((message) => ({ type: "git_fsck", message }));
  } catch (err) {
    const raw = `${err.stdout || ""}\n${err.stderr || err.message}`
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    issues = raw.map((message) => ({ type: "git_fsck_error", message }));
  }

  return {
    ok: issues.length === 0,
    engine: "git",
    checkedAt: new Date().toISOString(),
    objectCount,
    verifiedCount: issues.length === 0 ? objectCount : Math.max(0, objectCount - issues.length),
    branchCount: branches.length,
    issues,
  };
}

export async function syncGitRepoToDb(prisma, repository, actorUserId) {
  const ns = repository.org?.slug || repository.owner.username;
  const repoDir = getGitRepoPath(ns, repository.slug);
  if (!repoDir || !fs.existsSync(path.join(repoDir, "HEAD"))) {
    return { branches: [], syncedCommits: 0 };
  }

  const branches = await listGitBranches(repoDir);
  let syncedCommits = 0;

  for (const branch of branches) {
    await prisma.branch.upsert({
      where: { repoId_name: { repoId: repository.id, name: branch.name } },
      update: { commitHash: branch.commitHash },
      create: {
        repoId: repository.id,
        name: branch.name,
        commitHash: branch.commitHash,
      },
    });

    if (branch.commitHash) {
      const commits = await getGitCommits(repoDir, branch.commitHash, 200);
      if (commits.length > 0 && actorUserId) {
        const result = await prisma.commit.createMany({
          data: commits.map((c) => ({
            repoId: repository.id,
            authorId: actorUserId,
            hash: c.hash,
            parent: c.parent || null,
            branch: branch.name,
            message: c.message || "Commit",
            createdAt: c.timestamp ? new Date(c.timestamp) : new Date(),
          })),
          skipDuplicates: true,
        });
        syncedCommits += result.count || 0;
      }
    }
  }

  return { branches, syncedCommits };
}

export async function createGitArchiveStream(repoDir, ref, format = "zip") {
  const safeFormat = format === "tar.gz" ? "tar.gz" : "zip";
  return spawn("git", ["-C", repoDir, "archive", `--format=${safeFormat}`, ref], {
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export async function commitFileToGitBranch(
  repoDir,
  {
    branch = "main",
    filePath,
    content,
    message,
    authorName = "VersionHub",
    authorEmail = "noreply@versionhub.local",
  }
) {
  const cleanPath = String(filePath || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
  if (!cleanPath || cleanPath.includes("..") || cleanPath.startsWith(".git/")) {
    throw new Error("Invalid file path");
  }
  if (!isValidBranchName(branch)) {
    throw new Error("Invalid branch name");
  }

  const targetRef = `refs/heads/${branch.trim()}`;
  const parentHash = await resolveGitRef(repoDir, targetRef);

  const { stdout: blobHashOut } = await runGit(
    ["-C", repoDir, "hash-object", "-w", "--stdin"],
    { input: String(content ?? "") }
  );
  const blobHash = blobHashOut.trim();

  const tmpIndex = path.join(
    os.tmpdir(),
    `vh-idx-${Date.now()}-${Math.random().toString(16).slice(2)}`
  );
  const idxEnv = { GIT_INDEX_FILE: tmpIndex };

  try {
    if (parentHash) {
      await runGit(["-C", repoDir, "read-tree", parentHash], { env: idxEnv });
    } else {
      await runGit(["-C", repoDir, "read-tree", "--empty"], { env: idxEnv });
    }

    await runGit(
      ["-C", repoDir, "update-index", "--add", "--cacheinfo", `100644,${blobHash},${cleanPath}`],
      { env: idxEnv }
    );

    const { stdout: treeOut } = await runGit(["-C", repoDir, "write-tree"], { env: idxEnv });
    const treeHash = treeOut.trim();

    const commitArgs = ["-C", repoDir, "commit-tree", treeHash];
    if (parentHash) commitArgs.push("-p", parentHash);

    const commitMsg = String(message || `Update ${cleanPath}`).trim() || `Update ${cleanPath}`;
    const { stdout: commitOut } = await runGit(commitArgs, {
      env: {
        GIT_AUTHOR_NAME: authorName,
        GIT_AUTHOR_EMAIL: authorEmail,
        GIT_COMMITTER_NAME: authorName,
        GIT_COMMITTER_EMAIL: authorEmail,
      },
      input: commitMsg + "\n",
    });
    const newCommitHash = commitOut.trim();

    const updateArgs = parentHash
      ? ["-C", repoDir, "update-ref", targetRef, newCommitHash, parentHash]
      : ["-C", repoDir, "update-ref", targetRef, newCommitHash];
    await runGit(updateArgs);

    return {
      commitHash: newCommitHash,
      blobHash,
      treeHash,
      parentHash,
      branch: branch.trim(),
      filePath: cleanPath,
      message: commitMsg,
    };
  } finally {
    if (fs.existsSync(tmpIndex)) {
      fs.unlinkSync(tmpIndex);
    }
  }
}

export async function searchCodeInGitRepo(repoDir, ref = "HEAD", query = "", maxMatches = 8) {
  const q = String(query || "").trim();
  if (!repoDir || !q || !fs.existsSync(path.join(repoDir, "HEAD"))) return [];
  const headHash = await resolveGitRef(repoDir, ref);
  if (!headHash) return [];

  try {
    const { stdout } = await runGit([
      "-C",
      repoDir,
      "grep",
      "-n",
      "-I",
      "-i",
      "-F",
      "--max-count=3",
      "-e",
      q,
      ref,
    ]);
    return stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(0, maxMatches)
      .map((line) => {
        // format: <ref>:<path>:<lineNum>:<content>
        const firstColon = line.indexOf(":");
        const afterRef = firstColon !== -1 ? line.slice(firstColon + 1) : line;
        const secondColon = afterRef.indexOf(":");
        const thirdColon = secondColon !== -1 ? afterRef.indexOf(":", secondColon + 1) : -1;
        if (secondColon === -1 || thirdColon === -1) return null;
        return {
          path: afterRef.slice(0, secondColon),
          line: Number.parseInt(afterRef.slice(secondColon + 1, thirdColon), 10) || 1,
          snippet: afterRef.slice(thirdColon + 1).trim().slice(0, 220),
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}
