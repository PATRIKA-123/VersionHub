import fs from "node:fs";
import path from "node:path";
import { writeObject, readObject } from "./objects.js";
import {
  VH_DIR,
  findVhDir,
  readIndex,
  writeIndex,
  getHeadRef,
  getCurrentBranch,
  readRef,
  writeRef,
} from "./store.js";

export { VH_DIR, findVhDir, getCurrentBranch, readIndex, readRef, writeRef, writeObject, readObject };

export function initRepo(targetDir = process.cwd(), defaultBranch = "main") {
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
  const repoRoot = path.dirname(vhDir);
  const absPath = path.resolve(repoRoot, filePath);
  if (!fs.existsSync(absPath)) {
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

  // Save tree snapshot as sorted JSON
  const treeHash = writeObject(vhDir, "tree", JSON.stringify(Object.fromEntries(entries), null, 2));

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

  while (currentHash) {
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
  return fs
    .readdirSync(headsDir)
    .filter((name) => fs.statSync(path.join(headsDir, name)).isFile())
    .sort();
}

export function createBranch(vhDir, branchName) {
  if (!/^[a-zA-Z0-9._/-]+$/.test(branchName)) {
    throw new Error("Invalid branch name");
  }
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

export function switchBranch(vhDir, branchName) {
  const branchRef = `refs/heads/${branchName}`;
  const commitHash = readRef(vhDir, branchRef);
  if (!commitHash) {
    throw new Error(`Branch '${branchName}' does not exist`);
  }

  // Update HEAD to point to the target branch
  fs.writeFileSync(path.join(vhDir, "HEAD"), `ref: ${branchRef}\n`);

  // Restore files from the target branch's commit tree into the working directory
  const { content: commitRaw } = readObject(vhDir, commitHash);
  const commitData = JSON.parse(commitRaw.toString("utf8"));
  const { content: treeRaw } = readObject(vhDir, commitData.tree);
  const tree = JSON.parse(treeRaw.toString("utf8"));

  const repoRoot = path.dirname(vhDir);
  for (const [relPath, blobHash] of Object.entries(tree)) {
    const { content: blobContent } = readObject(vhDir, blobHash);
    const fullPath = path.join(repoRoot, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, blobContent);
  }

  // Sync staging index to match the switched branch
  writeIndex(vhDir, tree);

  return { name: branchName, commitHash };
}
