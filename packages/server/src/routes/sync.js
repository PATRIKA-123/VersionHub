import express from "express";
import fs from "node:fs";
import path from "node:path";
import { requireAuth } from "../middleware/auth.js";
import { requireRepoAccess } from "../middleware/repoAccess.js";

const router = express.Router();
const STORAGE_ROOT = path.resolve(process.cwd(), "storage");

function assertSafeSegment(value, label) {
  if (!value || !/^[a-zA-Z0-9._-]+$/.test(value)) {
    throw new Error(`Invalid ${label}`);
  }
}

function getRepoStorageDir(owner, repo) {
  assertSafeSegment(owner, "owner");
  assertSafeSegment(repo, "repo");
  const resolved = path.resolve(STORAGE_ROOT, owner, repo);
  const rootWithSep = STORAGE_ROOT.endsWith(path.sep)
    ? STORAGE_ROOT
    : STORAGE_ROOT + path.sep;
  if (!resolved.startsWith(rootWithSep)) {
    throw new Error("Invalid storage path");
  }
  return resolved;
}


// Helper to read a VersionHub object (strips the "<type> <size>\0" header)
function readStoredObject(repoDir, hash) {
  const objPath = path.join(repoDir, "objects", hash.slice(0, 2), hash.slice(2));
  if (!fs.existsSync(objPath)) return null;

  const raw = fs.readFileSync(objPath);
  const nullIdx = raw.indexOf(0);
  if (nullIdx === -1) {
    return { type: "unknown", size: raw.length, content: raw };
  }

  const header = raw.subarray(0, nullIdx).toString("utf8");
  const [type, sizeStr] = header.split(" ");
  const content = raw.subarray(nullIdx + 1);
  return { type, size: Number(sizeStr) || content.length, content };
}

function readBranchCommit(repoDir, branch) {
  const refPath = path.join(repoDir, "refs", "heads", branch);
  if (!fs.existsSync(refPath)) return null;
  return fs.readFileSync(refPath, "utf8").trim();
}

// --------------------------------------------------
// Existing Sync Endpoints: Push & Pull
// --------------------------------------------------

router.post("/:owner/:repo/push", requireAuth, requireRepoAccess("WRITE"), (req, res) => {
  try {
    const { owner, repo } = req.params;
    const { branch, commitHash, objects } = req.body;

    if (!branch || !commitHash || !Array.isArray(objects)) {
      return res.status(400).json({ error: "Missing branch, commitHash, or objects" });
    }

    const repoDir = getRepoStorageDir(owner, repo);
    const objectsDir = path.join(repoDir, "objects");
    const refPath = path.join(repoDir, "refs", "heads", branch);

    for (const obj of objects) {
      if (!obj.hash || !obj.data) continue;
      const objPath = path.join(objectsDir, obj.hash.slice(0, 2), obj.hash.slice(2));
      if (!fs.existsSync(objPath)) {
        fs.mkdirSync(path.dirname(objPath), { recursive: true });
        fs.writeFileSync(objPath, Buffer.from(obj.data, "base64"));
      }
    }

    fs.mkdirSync(path.dirname(refPath), { recursive: true });
    fs.writeFileSync(refPath, `${commitHash}\n`);

    return res.json({ message: `Pushed ${branch} (${commitHash.slice(0, 8)})` });
  } catch (err) {
    console.error("Push error:", err);
    return res.status(500).json({ error: "Failed to push objects" });
  }
});

router.get("/:owner/:repo/pull/:branch", requireAuth, requireRepoAccess("READ"), (req, res) => {
  try {
    const { owner, repo, branch } = req.params;
    const repoDir = getRepoStorageDir(owner, repo);
    const commitHash = readBranchCommit(repoDir, branch);

    if (!commitHash) {
      return res.status(404).json({ error: `Branch '${branch}' not found` });
    }

    const objectsDir = path.join(repoDir, "objects");
    const objects = [];

    if (fs.existsSync(objectsDir)) {
      for (const prefix of fs.readdirSync(objectsDir)) {
        const pDir = path.join(objectsDir, prefix);
        if (!fs.statSync(pDir).isDirectory()) continue;
        for (const rest of fs.readdirSync(pDir)) {
          const hash = prefix + rest;
          const data = fs.readFileSync(path.join(pDir, rest)).toString("base64");
          objects.push({ hash, data });
        }
      }
    }

    return res.json({ branch, commitHash, objects });
  } catch (err) {
    console.error("Pull error:", err);
    return res.status(500).json({ error: "Failed to pull objects" });
  }
});

// --------------------------------------------------
// Phase 1: Repository Explorer APIs
// --------------------------------------------------

// 1. List all pushed branches
router.get("/:owner/:repo/branches", requireAuth, requireRepoAccess("READ"), (req, res) => {
  try {
    const { owner, repo } = req.params;
    const headsDir = path.join(getRepoStorageDir(owner, repo), "refs", "heads");

    if (!fs.existsSync(headsDir)) {
      return res.json({ branches: [] });
    }

    const branches = fs
      .readdirSync(headsDir)
      .filter((name) => fs.statSync(path.join(headsDir, name)).isFile())
      .map((name) => ({
        name,
        commitHash: fs.readFileSync(path.join(headsDir, name), "utf8").trim(),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return res.json({ branches });
  } catch (err) {
    console.error("Branches error:", err);
    return res.status(500).json({ error: "Failed to list branches" });
  }
});

// 2. Get commit history for a branch
router.get("/:owner/:repo/commits/:branch", requireAuth, requireRepoAccess("READ"), (req, res) => {
  try {
    const { owner, repo, branch } = req.params;
    const repoDir = getRepoStorageDir(owner, repo);
    let currentHash = readBranchCommit(repoDir, branch);

    if (!currentHash) {
      return res.status(404).json({ error: `Branch '${branch}' not found` });
    }

    const commits = [];
    const visited = new Set();

    while (currentHash && !visited.has(currentHash)) {
      visited.add(currentHash);
      const obj = readStoredObject(repoDir, currentHash);
      if (!obj) break;

      const data = JSON.parse(obj.content.toString("utf8"));
      commits.push({ hash: currentHash, ...data });
      currentHash = data.parent || null;
    }

    return res.json({ branch, commits });
  } catch (err) {
    console.error("Commits error:", err);
    return res.status(500).json({ error: "Failed to read commit history" });
  }
});

// 3. Get file tree for a branch's latest commit
router.get("/:owner/:repo/tree/:branch", requireAuth, requireRepoAccess("READ"), (req, res) => {
  try {
    const { owner, repo, branch } = req.params;
    const repoDir = getRepoStorageDir(owner, repo);
    const commitHash = readBranchCommit(repoDir, branch);

    if (!commitHash) {
      return res.status(404).json({ error: `Branch '${branch}' not found` });
    }

    const commitObj = readStoredObject(repoDir, commitHash);
    if (!commitObj) {
      return res.status(404).json({ error: "Commit object missing" });
    }

    const commitData = JSON.parse(commitObj.content.toString("utf8"));
    const treeObj = readStoredObject(repoDir, commitData.tree);
    if (!treeObj) {
      return res.status(404).json({ error: "Tree object missing" });
    }

    const treeMap = JSON.parse(treeObj.content.toString("utf8"));
    const files = Object.entries(treeMap)
      .map(([filePath, hash]) => ({ path: filePath, hash }))
      .sort((a, b) => a.path.localeCompare(b.path));

    return res.json({ branch, commitHash, treeHash: commitData.tree, files });
  } catch (err) {
    console.error("Tree error:", err);
    return res.status(500).json({ error: "Failed to read file tree" });
  }
});

// 4. Get decoded blob content by SHA-256 hash
router.get("/:owner/:repo/blob/:hash", requireAuth, requireRepoAccess("READ"), (req, res) => {
  try {
    const { owner, repo, hash } = req.params;
    if (!/^[a-f0-9]{64}$/i.test(hash)) {
      return res.status(400).json({ error: "Invalid SHA-256 object hash" });
    }

    const repoDir = getRepoStorageDir(owner, repo);
    const obj = readStoredObject(repoDir, hash);
    if (!obj) {
      return res.status(404).json({ error: "Blob not found" });
    }

    return res.json({
      hash,
      type: obj.type,
      size: obj.size,
      content: obj.content.toString("utf8"),
    });
  } catch (err) {
    console.error("Blob error:", err);
    return res.status(500).json({ error: "Failed to read blob content" });
  }
});

export default router;
