import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export function hashContent(bufferOrString) {
  return crypto.createHash("sha256").update(bufferOrString).digest("hex");
}

function getObjectPath(vhDir, hash) {
  // Store as objects/<first 2 chars>/<remaining 62 chars>
  return path.join(vhDir, "objects", hash.slice(0, 2), hash.slice(2));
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
