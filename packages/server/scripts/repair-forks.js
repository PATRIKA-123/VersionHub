// Makes forks created with `git clone --shared` independent of the original repo.
// Run once from packages/server:  node scripts/repair-forks.js
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { GIT_STORAGE_ROOT } from "../src/lib/git.js";

const git = (dir, ...args) =>
  execFileSync("git", ["--git-dir", dir, ...args], { stdio: "pipe" });

const dirs = (root) =>
  fs.existsSync(root)
    ? fs.readdirSync(root, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => path.join(root, d.name))
    : [];

let repaired = 0;
let failed = 0;
for (const repo of dirs(GIT_STORAGE_ROOT).flatMap(dirs)) {
  const alternates = path.join(repo, "objects", "info", "alternates");
  if (!fs.existsSync(alternates)) continue;
  const backup = `${alternates}.bak`;
  try {
    git(repo, "repack", "-a", "-d"); // copy borrowed objects into this repo
    fs.renameSync(alternates, backup);
    git(repo, "fsck", "--connectivity-only");
    fs.rmSync(backup);
    repaired++;
    console.log("Repaired", repo);
  } catch (err) {
    if (fs.existsSync(backup)) fs.renameSync(backup, alternates);
    failed++;
    console.error("Could not repair", repo, String(err.stderr || err.message));
  }
}
console.log(`Done. Repaired: ${repaired}, failed: ${failed}`);
