import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const STORAGE_ROOT = path.resolve(process.cwd(), "storage");
const SHA256_REGEX = /^[a-f0-9]{64}$/i;
const SEGMENT_REGEX = /^[a-zA-Z0-9._-]+$/;

export function sha256Hex(bufferOrString) {
  return crypto.createHash("sha256").update(bufferOrString).digest("hex");
}

export function isValidHash(hash) {
  return typeof hash === "string" && SHA256_REGEX.test(hash);
}

export function isValidBranchName(name) {
  if (!name || typeof name !== "string") return false;
  const trimmed = name.trim();
  if (
    !trimmed ||
    trimmed.includes("..") ||
    trimmed.includes("\\") ||
    trimmed.startsWith("/") ||
    trimmed.endsWith("/") ||
    trimmed.includes("//")
  ) {
    return false;
  }
  return /^[a-zA-Z0-9._/-]+$/.test(trimmed);
}

function isInsideDir(baseDir, targetPath) {
  const baseWithSep = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;
  return targetPath.startsWith(baseWithSep);
}

export function resolveSafeRepoPath(owner, repo) {
  if (
    !owner ||
    !repo ||
    !SEGMENT_REGEX.test(owner) ||
    !SEGMENT_REGEX.test(repo)
  ) {
    return null;
  }
  const target = path.resolve(STORAGE_ROOT, owner.toLowerCase(), repo.toLowerCase());
  return isInsideDir(STORAGE_ROOT, target) ? target : null;
}

export function getExistingRepoDir(owner, repo) {
  const lower = resolveSafeRepoPath(owner, repo);
  if (lower && fs.existsSync(lower)) return lower;
  if (owner && repo && SEGMENT_REGEX.test(owner) && SEGMENT_REGEX.test(repo)) {
    const exact = path.resolve(STORAGE_ROOT, owner, repo);
    if (isInsideDir(STORAGE_ROOT, exact) && fs.existsSync(exact)) return exact;
  }
  return lower;
}

export function resolveSafeRefPath(repoDir, branch) {
  if (!isValidBranchName(branch)) return null;
  const headsDir = path.resolve(repoDir, "refs", "heads");
  const refPath = path.resolve(headsDir, branch.trim());
  return isInsideDir(headsDir, refPath) ? refPath : null;
}

export function readBranchCommit(repoDir, branch) {
  const refPath = resolveSafeRefPath(repoDir, branch);
  if (!refPath || !fs.existsSync(refPath)) return null;
  const value = fs.readFileSync(refPath, "utf8").trim();
  return isValidHash(value) ? value : null;
}

export function writeBranchCommit(repoDir, branch, commitHash) {
  if (!isValidHash(commitHash)) {
    throw new Error("Invalid commit hash");
  }
  const refPath = resolveSafeRefPath(repoDir, branch);
  if (!refPath) {
    throw new Error("Invalid branch name");
  }
  fs.mkdirSync(path.dirname(refPath), { recursive: true });
  fs.writeFileSync(refPath, `${commitHash}\n`);
}

export function listDiskBranches(repoDir) {
  const headsDir = path.resolve(repoDir, "refs", "heads");
  if (!fs.existsSync(headsDir)) return [];

  const results = [];
  const walk = (dir, prefix = "") => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const name = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, name);
      } else if (entry.isFile()) {
        const hash = fs.readFileSync(full, "utf8").trim();
        results.push({ name, commitHash: isValidHash(hash) ? hash : null });
      }
    }
  };
  walk(headsDir);
  return results.sort((a, b) => a.name.localeCompare(b.name));
}

export function getObjectPath(repoDir, hash) {
  if (!isValidHash(hash)) return null;
  const objectsDir = path.resolve(repoDir, "objects");
  const objPath = path.resolve(objectsDir, hash.slice(0, 2), hash.slice(2));
  return isInsideDir(objectsDir, objPath) ? objPath : null;
}

export function writeStoredObjectRaw(repoDir, hash, buffer) {
  if (!isValidHash(hash)) {
    throw new Error("Invalid object hash");
  }
  const actual = sha256Hex(buffer);
  if (actual !== hash.toLowerCase()) {
    throw new Error(`Hash mismatch for object ${hash}`);
  }
  const objPath = getObjectPath(repoDir, hash);
  if (!objPath) {
    throw new Error("Invalid object path");
  }
  if (!fs.existsSync(objPath)) {
    fs.mkdirSync(path.dirname(objPath), { recursive: true });
    fs.writeFileSync(objPath, buffer);
  }
}

export function readStoredObject(repoDir, hash) {
  const objPath = getObjectPath(repoDir, hash);
  if (!objPath || !fs.existsSync(objPath)) return null;

  const raw = fs.readFileSync(objPath);
  const nullIdx = raw.indexOf(0);
  if (nullIdx === -1) {
    return { type: "unknown", size: raw.length, content: raw, raw };
  }

  const header = raw.subarray(0, nullIdx).toString("utf8");
  const [type, sizeStr] = header.split(" ");
  const content = raw.subarray(nullIdx + 1);
  return { type, size: Number(sizeStr) || content.length, content, raw };
}

export function readCommitObject(repoDir, commitHash) {
  const obj = readStoredObject(repoDir, commitHash);
  if (!obj || obj.type !== "commit") return null;
  try {
    const data = JSON.parse(obj.content.toString("utf8"));
    return { hash: commitHash, ...data };
  } catch {
    return null;
  }
}

export function readTreeMap(repoDir, treeHash) {
  if (!treeHash) return {};
  const obj = readStoredObject(repoDir, treeHash);
  if (!obj || obj.type !== "tree") return {};
  try {
    return JSON.parse(obj.content.toString("utf8"));
  } catch {
    return {};
  }
}

export function readCommitHistoryFromDisk(repoDir, startHash, maxCommits = 500) {
  const commits = [];
  const visited = new Set();
  let currentHash = startHash;

  while (currentHash && !visited.has(currentHash) && commits.length < maxCommits) {
    visited.add(currentHash);
    const commit = readCommitObject(repoDir, currentHash);
    if (!commit) break;
    commits.push(commit);
    currentHash = commit.parent || null;
  }

  return commits;
}

export function isAncestorCommit(repoDir, ancestorHash, descendantHash) {
  if (!ancestorHash) return true;
  if (!descendantHash) return false;
  if (ancestorHash === descendantHash) return true;
  const visited = new Set();
  let current = descendantHash;
  while (current && !visited.has(current)) {
    visited.add(current);
    const commit = readCommitObject(repoDir, current);
    if (!commit) return false;
    if (commit.parent === ancestorHash) return true;
    current = commit.parent || null;
  }
  return false;
}

function buildLineDiff(oldText = "", newText = "") {
  const oldLines = oldText === "" ? [] : oldText.replace(/\r\n/g, "\n").split("\n");
  const newLines = newText === "" ? [] : newText.replace(/\r\n/g, "\n").split("\n");

  // Simple LCS diff capped for very large files
  if (oldLines.length * newLines.length > 160000) {
    const lines = [
      ...oldLines.map((text, i) => ({ type: "del", oldNum: i + 1, newNum: null, text })),
      ...newLines.map((text, i) => ({ type: "add", oldNum: null, newNum: i + 1, text })),
    ];
    return {
      lines,
      additions: newLines.length,
      deletions: oldLines.length,
      hunk: `@@ -1,${oldLines.length} +1,${newLines.length} @@`,
    };
  }

  const m = oldLines.length;
  const n = newLines.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (oldLines[i] === newLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const lines = [];
  let i = 0;
  let j = 0;
  let additions = 0;
  let deletions = 0;

  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      lines.push({ type: "ctx", oldNum: i + 1, newNum: j + 1, text: oldLines[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: "del", oldNum: i + 1, newNum: null, text: oldLines[i] });
      deletions++;
      i++;
    } else {
      lines.push({ type: "add", oldNum: null, newNum: j + 1, text: newLines[j] });
      additions++;
      j++;
    }
  }

  while (i < m) {
    lines.push({ type: "del", oldNum: i + 1, newNum: null, text: oldLines[i] });
    deletions++;
    i++;
  }
  while (j < n) {
    lines.push({ type: "add", oldNum: null, newNum: j + 1, text: newLines[j] });
    additions++;
    j++;
  }

  return {
    lines,
    additions,
    deletions,
    hunk: `@@ -${m > 0 ? 1 : 0},${m} +${n > 0 ? 1 : 0},${n} @@`,
  };
}

export function diffTrees(repoDir, oldTreeHash, newTreeHash) {
  const oldTree = readTreeMap(repoDir, oldTreeHash);
  const newTree = readTreeMap(repoDir, newTreeHash);
  const allPaths = Array.from(new Set([...Object.keys(oldTree), ...Object.keys(newTree)])).sort();

  const changedFiles = [];
  let totalAdditions = 0;
  let totalDeletions = 0;

  for (const filePath of allPaths) {
    const oldHash = oldTree[filePath] || null;
    const newHash = newTree[filePath] || null;
    if (oldHash === newHash) continue;

    const oldText = oldHash ? readStoredObject(repoDir, oldHash)?.content?.toString("utf8") ?? "" : "";
    const newText = newHash ? readStoredObject(repoDir, newHash)?.content?.toString("utf8") ?? "" : "";
    const status = !oldHash ? "A" : !newHash ? "D" : "M";
    const { lines, additions, deletions, hunk } = buildLineDiff(oldText, newText);
    totalAdditions += additions;
    totalDeletions += deletions;

    const patch = lines
      .map((l) => `${l.type === "add" ? "+" : l.type === "del" ? "-" : " "} ${l.text}`)
      .join("\n");

    changedFiles.push({
      path: filePath,
      status,
      oldHash,
      newHash,
      hunk,
      additions,
      deletions,
      lines,
      patch,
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

export function runRepoIntegrityCheck(repoDir) {
  const objectsDir = path.resolve(repoDir, "objects");
  const issues = [];
  let objectCount = 0;
  let verifiedCount = 0;

  if (fs.existsSync(objectsDir)) {
    for (const prefix of fs.readdirSync(objectsDir)) {
      const prefixDir = path.join(objectsDir, prefix);
      if (!fs.statSync(prefixDir).isDirectory()) continue;
      for (const rest of fs.readdirSync(prefixDir)) {
        const expectedHash = (prefix + rest).toLowerCase();
        objectCount++;
        if (!isValidHash(expectedHash)) {
          issues.push({ type: "invalid_hash", hash: expectedHash, message: "Non-SHA256 filename in object store" });
          continue;
        }
        const raw = fs.readFileSync(path.join(prefixDir, rest));
        const actualHash = sha256Hex(raw);
        if (actualHash !== expectedHash) {
          issues.push({
            type: "checksum_mismatch",
            hash: expectedHash,
            message: `Checksum mismatch (computed ${actualHash.slice(0, 12)})`,
          });
        } else {
          verifiedCount++;
        }
      }
    }
  }

  const branches = listDiskBranches(repoDir);
  for (const branch of branches) {
    if (!branch.commitHash) {
      issues.push({ type: "invalid_ref", branch: branch.name, message: "Branch ref is empty or invalid" });
      continue;
    }
    const commit = readCommitObject(repoDir, branch.commitHash);
    if (!commit) {
      issues.push({
        type: "missing_commit",
        branch: branch.name,
        hash: branch.commitHash,
        message: `Branch '${branch.name}' points to missing/corrupted commit`,
      });
      continue;
    }
    if (commit.tree && !readStoredObject(repoDir, commit.tree)) {
      issues.push({
        type: "missing_tree",
        branch: branch.name,
        hash: commit.tree,
        message: `Commit ${commit.hash.slice(0, 8)} references missing tree`,
      });
    }
  }

  return {
    ok: issues.length === 0,
    checkedAt: new Date().toISOString(),
    objectCount,
    verifiedCount,
    branchCount: branches.length,
    issues,
  };
}
