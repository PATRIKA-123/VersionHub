import fs from "node:fs";
import path from "node:path";
import {
  isValidHash,
  hashContent,
  writeObject,
  writeRawObjectVerified,
  readObject,
  verifyObjects,
} from "./objects.js";
import {
  VH_DIR,
  assertSafeRef,
  findVhDir,
  readIndex,
  writeIndex,
  getHeadRef,
  getCurrentBranch,
  readRef,
  writeRef,
} from "./store.js";

export {
  VH_DIR,
  findVhDir,
  getCurrentBranch,
  readIndex,
  readRef,
  writeRef,
  writeObject,
  writeRawObjectVerified,
  readObject,
  verifyObjects,
  isValidHash,
};

function isInsideDir(baseDir, targetPath) {
  const baseWithSep = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;
  return targetPath.startsWith(baseWithSep);
}

export function initRepo(targetDir = process.cwd(), defaultBranch = "main") {
  assertSafeRef(`refs/heads/${defaultBranch}`);
  const vhDir = path.join(path.resolve(targetDir), VH_DIR);
  if (fs.existsSync(vhDir)) {
    throw new Error("Already a VersionHub repository");
  }

  fs.mkdirSync(path.join(vhDir, "objects"), { recursive: true });
  fs.mkdirSync(path.join(vhDir, "refs", "heads"), { recursive: true });
  fs.writeFileSync(path.join(vhDir, "HEAD"), `ref: refs/heads/${defaultBranch}\n`);
  writeIndex(vhDir, {});

  return vhDir;
}

export function trackFile(vhDir, filePath) {
  const repoRoot = path.resolve(path.dirname(vhDir));
  const absPath = path.resolve(repoRoot, filePath);
  if (!isInsideDir(repoRoot, absPath)) {
    throw new Error(`Cannot track file outside repository: ${filePath}`);
  }
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
    throw new Error(`File not found: ${filePath}`);
  }

  const content = fs.readFileSync(absPath);
  const blobHash = writeObject(vhDir, "blob", content);
  const relPath = path.relative(repoRoot, absPath).replace(/\\/g, "/");

  const index = readIndex(vhDir);
  index[relPath] = blobHash;
  writeIndex(vhDir, index);

  return { path: relPath, hash: blobHash };
}

export function createCommit(vhDir, message, author = "local-user") {
  const index = readIndex(vhDir);
  const entries = Object.entries(index).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) {
    throw new Error("Nothing staged to commit. Use 'vh track <file>' first.");
  }

  const treeHash = writeObject(
    vhDir,
    "tree",
    JSON.stringify(Object.fromEntries(entries), null, 2)
  );

  const headRef = getHeadRef(vhDir);
  const parent = headRef ? readRef(vhDir, headRef) : null;

  const commitData = {
    tree: treeHash,
    parent,
    author,
    message,
    timestamp: new Date().toISOString(),
  };

  const commitHash = writeObject(vhDir, "commit", JSON.stringify(commitData, null, 2));

  if (headRef) {
    writeRef(vhDir, headRef, commitHash);
  }

  return { hash: commitHash, ...commitData };
}

export function getHistory(vhDir) {
  const headRef = getHeadRef(vhDir);
  let currentHash = headRef ? readRef(vhDir, headRef) : null;
  const commits = [];
  const visited = new Set();

  while (currentHash && !visited.has(currentHash)) {
    visited.add(currentHash);
    const { content } = readObject(vhDir, currentHash);
    const data = JSON.parse(content.toString("utf8"));
    commits.push({ hash: currentHash, ...data });
    currentHash = data.parent;
  }

  return commits;
}

export function listBranches(vhDir) {
  const headsDir = path.join(vhDir, "refs", "heads");
  if (!fs.existsSync(headsDir)) return [];

  const branches = [];
  const walk = (dir, prefix = "") => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const name = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, name);
      } else if (entry.isFile()) {
        branches.push(name);
      }
    }
  };
  walk(headsDir);
  return branches.sort();
}

export function createBranch(vhDir, branchName) {
  assertSafeRef(`refs/heads/${branchName}`);
  const branchRef = `refs/heads/${branchName}`;
  if (readRef(vhDir, branchRef)) {
    throw new Error(`Branch '${branchName}' already exists`);
  }

  const headRef = getHeadRef(vhDir);
  const currentCommit = headRef ? readRef(vhDir, headRef) : null;
  if (!currentCommit) {
    throw new Error("Cannot create a branch before making at least one commit");
  }

  writeRef(vhDir, branchRef, currentCommit);
  return { name: branchName, commitHash: currentCommit };
}

function readTree(vhDir, commitHash) {
  const commit = JSON.parse(readObject(vhDir, commitHash).content.toString("utf8"));
  return JSON.parse(readObject(vhDir, commit.tree).content.toString("utf8"));
}

// Throws if moving to commitHash would overwrite work that is not committed.
export function assertSafeToCheckout(vhDir, commitHash) {
  const repoRoot = path.resolve(path.dirname(vhDir));
  const headRef = getHeadRef(vhDir);
  const head = headRef ? readRef(vhDir, headRef) : null;
  const headTree = head ? readTree(vhDir, head) : {};
  const index = readIndex(vhDir);
  const target = readTree(vhDir, commitHash);
  const atRisk = new Set();

  // Staged but not committed
  for (const [file, hash] of Object.entries(index)) {
    if (headTree[file] !== hash) atRisk.add(file);
  }

  // Edited or untracked files that the checkout would overwrite or delete
  for (const file of new Set([...Object.keys(index), ...Object.keys(target)])) {
    const abs = path.resolve(repoRoot, file);
    if (!fs.existsSync(abs)) continue;
    const data = fs.readFileSync(abs);
    const hash = hashContent(Buffer.concat([Buffer.from(`blob ${data.length}\0`), data]));
    if (hash !== index[file] && hash !== target[file]) atRisk.add(file);
  }

  if (atRisk.size > 0) {
    throw new Error(
      `Your uncommitted changes would be lost: ${[...atRisk].join(", ")}. Commit them or move them first.`
    );
  }
}

export function restoreTree(vhDir, commitHash) {
  const { content: commitRaw } = readObject(vhDir, commitHash);
  const commitData = JSON.parse(commitRaw.toString("utf8"));
  const { content: treeRaw } = readObject(vhDir, commitData.tree);
  const targetTree = JSON.parse(treeRaw.toString("utf8"));

  const repoRoot = path.resolve(path.dirname(vhDir));
  const previousIndex = readIndex(vhDir);

  // Remove previously tracked files that do not exist in the target tree
  for (const prevPath of Object.keys(previousIndex)) {
    if (!(prevPath in targetTree)) {
      const absPrev = path.resolve(repoRoot, prevPath);
      if (isInsideDir(repoRoot, absPrev) && fs.existsSync(absPrev)) {
        fs.unlinkSync(absPrev);
      }
    }
  }

  for (const [relPath, blobHash] of Object.entries(targetTree)) {
    const { content: blobContent } = readObject(vhDir, blobHash);
    const fullPath = path.resolve(repoRoot, relPath);
    if (!isInsideDir(repoRoot, fullPath)) {
      throw new Error(`Unsafe path in tree: ${relPath}`);
    }
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, blobContent);
  }

  writeIndex(vhDir, targetTree);
  return targetTree;
}

export function switchBranch(vhDir, branchName) {
  assertSafeRef(`refs/heads/${branchName}`);
  const branchRef = `refs/heads/${branchName}`;
  const commitHash = readRef(vhDir, branchRef);
  if (!commitHash) {
    throw new Error(`Branch '${branchName}' does not exist`);
  }

  assertSafeToCheckout(vhDir, commitHash);
  restoreTree(vhDir, commitHash);
  fs.writeFileSync(path.join(vhDir, "HEAD"), `ref: ${branchRef}\n`);

  return { name: branchName, commitHash };
}
