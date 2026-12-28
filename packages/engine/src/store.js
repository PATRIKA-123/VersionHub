import fs from "node:fs";
import path from "node:path";

export const VH_DIR = ".versionhub";

function isInsideDir(baseDir, targetPath) {
  const baseWithSep = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;
  return targetPath.startsWith(baseWithSep);
}

export function assertSafeRef(ref) {
  if (
    !ref ||
    typeof ref !== "string" ||
    ref.includes("..") ||
    ref.includes("\\") ||
    ref.startsWith("/") ||
    ref.endsWith("/") ||
    ref.includes("//") ||
    !/^[a-zA-Z0-9._/-]+$/.test(ref)
  ) {
    throw new Error(`Invalid ref: ${ref}`);
  }
}

export function findVhDir(startDir = process.cwd()) {
  let current = path.resolve(startDir);
  while (true) {
    const candidate = path.join(current, VH_DIR);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

export function readIndex(vhDir) {
  const indexPath = path.join(vhDir, "index.json");
  if (!fs.existsSync(indexPath)) return {};
  return JSON.parse(fs.readFileSync(indexPath, "utf8"));
}

export function writeIndex(vhDir, index) {
  const indexPath = path.join(vhDir, "index.json");
  fs.writeFileSync(indexPath, JSON.stringify(index, null, 2));
}

export function getHeadRef(vhDir) {
  const headPath = path.join(vhDir, "HEAD");
  const content = fs.readFileSync(headPath, "utf8").trim();
  if (content.startsWith("ref: ")) {
    const ref = content.slice(5).trim();
    assertSafeRef(ref);
    return ref;
  }
  return null;
}

export function getCurrentBranch(vhDir) {
  const ref = getHeadRef(vhDir);
  if (!ref) return null;
  return ref.replace(/^refs\/heads\//, "");
}

export function readRef(vhDir, ref) {
  assertSafeRef(ref);
  const refPath = path.resolve(vhDir, ref);
  if (!isInsideDir(vhDir, refPath)) {
    throw new Error(`Invalid ref path: ${ref}`);
  }
  if (!fs.existsSync(refPath)) return null;
  const value = fs.readFileSync(refPath, "utf8").trim();
  return value || null;
}

export function writeRef(vhDir, ref, commitHash) {
  assertSafeRef(ref);
  if (!/^[a-f0-9]{64}$/i.test(commitHash)) {
    throw new Error(`Invalid commit hash: ${commitHash}`);
  }
  const refPath = path.resolve(vhDir, ref);
  if (!isInsideDir(vhDir, refPath)) {
    throw new Error(`Invalid ref path: ${ref}`);
  }
  fs.mkdirSync(path.dirname(refPath), { recursive: true });
  fs.writeFileSync(refPath, commitHash.toLowerCase() + "\n");
}
