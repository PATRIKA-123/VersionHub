#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  initRepo,
  findVhDir,
  trackFile,
  createCommit,
  getHistory,
  getCurrentBranch,
  readIndex,
  readRef,
  writeRef,
  listBranches,
  createBranch,
  switchBranch,
  restoreTree,
  assertSafeToCheckout,
  readObject,
  writeRawObjectVerified,
  verifyObjects,
  isValidHash,
} from "@versionhub/engine";

const CONFIG_PATH = path.join(os.homedir(), ".versionhubrc");
const DEFAULT_SERVER = "http://localhost:5000";

function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) return {};
  return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
}

function parseTarget(target) {
  if (!target || typeof target !== "string") return null;
  const parts = target.split("/");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return parts;
}

const [, , command, ...args] = process.argv;

function requireRepo() {
  const vhDir = findVhDir();
  if (!vhDir) {
    console.error("Error: Not a VersionHub repository. Run 'vh init' first.");
    process.exit(1);
  }
  return vhDir;
}

try {
  switch (command) {
    case "init": {
      const vhDir = initRepo(process.cwd(), args[0] || "main");
      console.log(`Initialized empty VersionHub repository in ${vhDir}`);
      break;
    }

    case "track": {
      const vhDir = requireRepo();
      const filePath = args[0];
      if (!filePath) {
        console.error("Usage: vh track <file>");
        process.exit(1);
      }
      const { path: relPath, hash } = trackFile(vhDir, filePath);
      console.log(`Staged ${relPath} (${hash.slice(0, 8)})`);
      break;
    }

    case "status": {
      const vhDir = requireRepo();
      const branch = getCurrentBranch(vhDir) || "detached";
      const index = readIndex(vhDir);
      const files = Object.keys(index);

      console.log(`On branch ${branch}`);
      if (files.length === 0) {
        console.log("Nothing staged for commit.");
      } else {
        console.log("Staged files:");
        for (const f of files) {
          console.log(`  + ${f} (${index[f].slice(0, 8)})`);
        }
      }
      break;
    }

    case "commit": {
      const vhDir = requireRepo();
      const mIndex = args.indexOf("-m");
      const message = mIndex !== -1 ? args[mIndex + 1] : args.join(" ");
      if (!message) {
        console.error('Usage: vh commit -m "Your commit message"');
        process.exit(1);
      }
      const commit = createCommit(vhDir, message);
      console.log(`[${getCurrentBranch(vhDir)} ${commit.hash.slice(0, 8)}] ${commit.message}`);
      break;
    }

    case "history": {
      const vhDir = requireRepo();
      const commits = getHistory(vhDir);
      if (commits.length === 0) {
        console.log("No commits yet.");
        break;
      }
      for (const c of commits) {
        console.log(`commit ${c.hash}`);
        console.log(`Author: ${c.author}`);
        console.log(`Date:   ${c.timestamp}`);
        console.log(`\n    ${c.message}\n`);
      }
      break;
    }

    case "branch": {
      const vhDir = requireRepo();
      const branchName = args[0];
      if (!branchName) {
        const current = getCurrentBranch(vhDir);
        const branches = listBranches(vhDir);
        if (branches.length === 0) {
          console.log("No branches yet (make a commit first).");
          break;
        }
        for (const b of branches) {
          console.log(b === current ? `* ${b}` : `  ${b}`);
        }
        break;
      }
      const created = createBranch(vhDir, branchName);
      console.log(`Created branch '${created.name}' at ${created.commitHash.slice(0, 8)}`);
      break;
    }

    case "switch": {
      const vhDir = requireRepo();
      const branchName = args[0];
      if (!branchName) {
        console.error("Usage: vh switch <branch>");
        process.exit(1);
      }
      const switched = switchBranch(vhDir, branchName);
      console.log(`Switched to branch '${switched.name}' (${switched.commitHash.slice(0, 8)})`);
      break;
    }

    case "fsck": {
      const vhDir = requireRepo();
      const result = verifyObjects(vhDir);
      if (result.ok) {
        console.log(`Integrity OK: verified ${result.checked} object(s).`);
      } else {
        console.error(`Integrity FAILED (${result.issues.length} issue(s)):`);
        for (const issue of result.issues) {
          console.error(`  - ${issue}`);
        }
        process.exit(1);
      }
      break;
    }

    case "login": {
      const token = args[0];
      const serverUrl = (args[1] || DEFAULT_SERVER).replace(/\/+$/, "");
      if (!token) {
        console.error("Usage: vh login <token> [serverUrl]");
        process.exit(1);
      }
      fs.writeFileSync(
        CONFIG_PATH,
        JSON.stringify({ token, serverUrl }, null, 2),
        { mode: 0o600 }
      );
      console.log(`Saved credentials for ${serverUrl}`);
      break;
    }

    case "push": {
      const vhDir = requireRepo();
      const parsedTarget = parseTarget(args[0]);
      if (!parsedTarget) {
        console.error("Usage: vh push <owner/repo>");
        process.exit(1);
      }
      const { token, serverUrl = DEFAULT_SERVER } = loadConfig();
      if (!token) {
        console.error("Not logged in. Run: vh login <token>");
        process.exit(1);
      }

      const [owner, repo] = parsedTarget;
      const branch = getCurrentBranch(vhDir);
      if (!branch) {
        console.error("Detached HEAD: switch to a branch before pushing.");
        process.exit(1);
      }
      const commitHash = readRef(vhDir, `refs/heads/${branch}`);
      if (!commitHash) {
        console.error("No commits on current branch to push.");
        process.exit(1);
      }

      const objectsDir = path.join(vhDir, "objects");
      const objects = [];
      if (fs.existsSync(objectsDir)) {
        for (const prefix of fs.readdirSync(objectsDir)) {
          const pDir = path.join(objectsDir, prefix);
          if (!fs.statSync(pDir).isDirectory()) continue;
          for (const rest of fs.readdirSync(pDir)) {
            const hash = prefix + rest;
            if (!isValidHash(hash)) continue;
            const data = fs.readFileSync(path.join(pDir, rest)).toString("base64");
            objects.push({ hash, data });
          }
        }
      }

      const res = await fetch(
        `${serverUrl.replace(/\/+$/, "")}/api/repos/${owner}/${repo}/push`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ branch, commitHash, objects }),
        }
      );

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        console.error(`Push failed (${res.status}): ${body.error || res.statusText}`);
        process.exit(1);
      }
      console.log(body.message || `Pushed ${branch}`);
      break;
    }

    case "pull": {
      const vhDir = requireRepo();
      const parsedTarget = parseTarget(args[0]);
      if (!parsedTarget) {
        console.error("Usage: vh pull <owner/repo> [branch]");
        process.exit(1);
      }
      const { token, serverUrl = DEFAULT_SERVER } = loadConfig();
      if (!token) {
        console.error("Not logged in. Run: vh login <token>");
        process.exit(1);
      }

      const [owner, repo] = parsedTarget;
      const currentBranch = getCurrentBranch(vhDir);
      const branch = args[1] || currentBranch || "main";

      const res = await fetch(
        `${serverUrl.replace(/\/+$/, "")}/api/repos/${owner}/${repo}/pull/${encodeURIComponent(branch)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        console.error(`Pull failed (${res.status}): ${body.error || res.statusText}`);
        process.exit(1);
      }

      if (!isValidHash(body.commitHash) || !Array.isArray(body.objects)) {
        console.error("Invalid pull response from server.");
        process.exit(1);
      }

      for (const obj of body.objects) {
        writeRawObjectVerified(vhDir, obj.hash, Buffer.from(obj.data, "base64"));
      }

      // Refuse to move the branch if it has commits the server does not have
      const local = readRef(vhDir, `refs/heads/${branch}`);
      let cursor = body.commitHash;
      while (local && cursor && cursor !== local) {
        cursor = JSON.parse(readObject(vhDir, cursor).content.toString("utf8")).parent;
      }
      if (local && cursor !== local) {
        console.error(`Pull stopped: local '${branch}' has commits that are not on the server.`);
        process.exit(1);
      }
      if (currentBranch === branch) {
        assertSafeToCheckout(vhDir, body.commitHash);
        restoreTree(vhDir, body.commitHash);
      }
      writeRef(vhDir, `refs/heads/${branch}`, body.commitHash);
      console.log(
        `Pulled ${branch} (${body.commitHash.slice(0, 8)}) with ${body.objects.length} verified objects`
      );
      break;
    }

    default: {
      console.log(`VersionHub CLI (vh)

Usage:
  vh init [branch]            Initialize a new repository
  vh track <file>             Stage a file snapshot
  vh status                   Show staged files and current branch
  vh commit -m "message"      Create a new commit
  vh history                  Show commit history
  vh branch [name]            List branches or create a new branch
  vh switch <branch>          Switch to another branch
  vh fsck                     Verify SHA-256 integrity of local objects
  vh login <token> [url]      Save server credentials
  vh push <owner/repo>        Push current branch to server
  vh pull <owner/repo> [br]   Pull a branch from server`);
    }
  }
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
