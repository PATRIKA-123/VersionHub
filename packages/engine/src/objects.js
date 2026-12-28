import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const SHA256_REGEX = /^[a-f0-9]{64}$/i;

export function isValidHash(hash) {
  return typeof hash === "string" && SHA256_REGEX.test(hash);
}

export function hashContent(bufferOrString) {
  return crypto.createHash("sha256").update(bufferOrString).digest("hex");
}

function getObjectPath(vhDir, hash) {
  if (!isValidHash(hash)) {
    throw new Error(`Invalid SHA-256 object hash: ${hash}`);
  }
  const normalized = hash.toLowerCase();
  return path.join(vhDir, "objects", normalized.slice(0, 2), normalized.slice(2));
}

export function writeObject(vhDir, type, content) {
  const payload = Buffer.from(content);
  const header = Buffer.from(`${type} ${payload.length}\0`);
  const fullData = Buffer.concat([header, payload]);
  const hash = hashContent(fullData);

  const objectPath = getObjectPath(vhDir, hash);
  if (!fs.existsSync(objectPath)) {
    fs.mkdirSync(path.dirname(objectPath), { recursive: true });
    fs.writeFileSync(objectPath, fullData);
  }

  return hash;
}

export function writeRawObjectVerified(vhDir, hash, buffer) {
  if (!isValidHash(hash)) {
    throw new Error(`Invalid SHA-256 object hash: ${hash}`);
  }
  const normalized = hash.toLowerCase();
  const actual = hashContent(buffer);
  if (actual !== normalized) {
    throw new Error(`Integrity check failed for object ${normalized}`);
  }
  const objectPath = getObjectPath(vhDir, normalized);
  if (!fs.existsSync(objectPath)) {
    fs.mkdirSync(path.dirname(objectPath), { recursive: true });
    fs.writeFileSync(objectPath, buffer);
  }
  return normalized;
}

export function readObject(vhDir, hash) {
  const objectPath = getObjectPath(vhDir, hash);
  if (!fs.existsSync(objectPath)) {
    throw new Error(`Object not found: ${hash}`);
  }

  const raw = fs.readFileSync(objectPath);
  const nullIndex = raw.indexOf(0);
  if (nullIndex === -1) {
    throw new Error(`Corrupted object: ${hash}`);
  }

  const header = raw.subarray(0, nullIndex).toString("utf8");
  const [type] = header.split(" ");
  const content = raw.subarray(nullIndex + 1);

  return { type, content };
}

export function verifyObjects(vhDir) {
  const objectsDir = path.join(vhDir, "objects");
  const issues = [];
  let checked = 0;

  if (!fs.existsSync(objectsDir)) {
    return { ok: true, checked: 0, issues: [] };
  }

  for (const prefix of fs.readdirSync(objectsDir)) {
    const pDir = path.join(objectsDir, prefix);
    if (!fs.statSync(pDir).isDirectory()) continue;
    for (const rest of fs.readdirSync(pDir)) {
      const expected = (prefix + rest).toLowerCase();
      checked++;
      if (!isValidHash(expected)) {
        issues.push(`Invalid object filename: ${expected}`);
        continue;
      }
      const raw = fs.readFileSync(path.join(pDir, rest));
      const actual = hashContent(raw);
      if (actual !== expected) {
        issues.push(`Checksum mismatch for ${expected} (got ${actual})`);
      }
    }
  }

  return { ok: issues.length === 0, checked, issues };
}
