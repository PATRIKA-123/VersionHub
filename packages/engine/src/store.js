import fs from "node:fs";
import path from "node:path";

export const VH_DIR = ".versionhub";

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
    return content.slice(5).trim();
  }
  return null;
}

export function getCurrentBranch(vhDir) {
  const ref = getHeadRef(vhDir);
  if (!ref) return null;
  return ref.replace("refs/heads/", "");
}

export function readRef(vhDir, ref) {
  const refPath = path.join(vhDir, ref);
  if (!fs.existsSync(refPath)) return null;
  const value = fs.readFileSync(refPath, "utf8").trim();
  return value || null;
}

export function writeRef(vhDir, ref, commitHash) {
  const refPath = path.join(vhDir, ref);
  fs.mkdirSync(path.dirname(refPath), { recursive: true });
  fs.writeFileSync(refPath, commitHash + "\n");
}
