import { Server } from "socket.io";
import { isSessionCurrent } from "./authChecks.js";
import jwt from "jsonwebtoken";
import * as Y from "yjs";
import { prisma } from "./prisma.js";
import { COOKIE_NAME, JWT_SECRET, publicProfileSelect } from "./config.js";
import { getGitRepoPath, hasGitRepo, runGit } from "./git.js";
import { getExistingRepoDir, readBranchCommit, readCommitObject, readStoredObject, readTreeMap } from "./storage.js";

let ioInstance = null;
// Map<roomKey, Map<socketId, { id, username, displayName, avatarUrl, color }>>
const reviewPresence = new Map();
const editorDocs = new Map(); // Map<editorRoomKey, { doc: Y.Doc, members: Map<socketId, user>, owner, repo, branch, filePath, lastTouched }>

const CURSOR_COLORS = [
  "#8b5cf6", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#14b8a6", "#f97316",
];

function colorForUser(seed = "vh") {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return CURSOR_COLORS[Math.abs(hash) % CURSOR_COLORS.length];
}

export function repoRoom(owner, repo) {
  return `repo:${String(owner).toLowerCase()}/${String(repo).toLowerCase()}`;
}

export function reviewRoom(repoId, reviewNumber) {
  return `review:${repoId}:${reviewNumber}`;
}

export function editorRoom(repoId, branch, filePath) {
  return `editor:${repoId}:${branch}:${filePath}`;
}

function getPresenceList(map, room) {
  const members = map.get(room);
  if (!members) return [];
  const byKey = new Map();
  for (const user of members.values()) {
    const key = user.id || user.username;
    if (!byKey.has(key)) byKey.set(key, user);
  }
  return Array.from(byKey.values());
}

function parseCookies(cookieHeader = "") {
  const result = {};
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

async function readInitialFileContent(repository, branch, filePath) {
  const ns = repository.org?.slug || repository.owner.username;
  const slug = repository.slug;
  if (hasGitRepo(ns, slug)) {
    const gitDir = getGitRepoPath(ns, slug);
    try {
      const { stdout } = await runGit(["-C", gitDir, "show", `refs/heads/${branch}:${filePath}`]);
      return stdout;
    } catch {
      return "";
    }
  }
  const dir = getExistingRepoDir(ns, slug);
  if (!dir) return "";
  const head = readBranchCommit(dir, branch);
  if (!head) return "";
  const commit = readCommitObject(dir, head);
  const tree = commit?.tree ? readTreeMap(dir, commit.tree) : {};
  const blobHash = tree[filePath];
  if (!blobHash) return "";
  return readStoredObject(dir, blobHash)?.content?.toString("utf8") || "";
}

async function findAccessibleRepo(user, owner, repo) {
  const repository = await prisma.repository.findFirst({
    where: {
      slug: { equals: repo, mode: "insensitive" },
      OR: [
        { orgId: null, owner: { username: { equals: owner, mode: "insensitive" } } },
        { org: { slug: { equals: owner, mode: "insensitive" } } },
      ],
    },
    include: {
      owner: { select: { id: true, username: true } },
      org: {
        select: {
          id: true,
          slug: true,
          members: user ? { where: { userId: user.id }, select: { role: true } } : false,
        },
      },
      collaborators: user
        ? { where: { userId: user.id }, select: { role: true } }
        : false,
    },
  });
  if (!repository) return null;
  const orgRole = repository.org?.members?.[0]?.role || null;
  const collabRole = repository.collaborators?.[0]?.role || null;
  const isOwner = Boolean(user && (repository.ownerId === user.id || orgRole === "OWNER" || orgRole === "ADMIN"));
  const canWrite = isOwner || collabRole === "WRITE" || orgRole === "MEMBER";
  const canRead = repository.isPublic || canWrite || collabRole === "READ";
  if (!canRead) return null;
  return { repository, canWrite };
}

export function initRealtime(httpServer, allowedOrigins) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
    maxHttpBufferSize: 5 * 1024 * 1024,
  });

  ioInstance.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie || "");
      const token = cookies[COOKIE_NAME];
      if (!token) {
        socket.data.user = null;
        return next();
      }
      const payload = jwt.verify(token, JWT_SECRET);
      if (payload.type === "2fa_challenge") {
        socket.data.user = null;
        return next();
      }
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { ...publicProfileSelect, sessionsValidFrom: true },
      });
      const current = user && isSessionCurrent(payload, user.sessionsValidFrom);
      if (current) delete user.sessionsValidFrom;
      socket.data.user = current ? user : null;
      return next();
    } catch {
      socket.data.user = null;
      return next();
    }
  });

  ioInstance.on("connection", (socket) => {
    const joinedReviewRooms = new Set();
    const joinedEditorRooms = new Set();

    socket.on("repo:join", async ({ owner, repo } = {}) => {
      if (!owner || !repo) return;
      const access = await findAccessibleRepo(socket.data.user, owner, repo);
      if (!access) return;
      socket.join(repoRoom(owner, repo));
    });

    socket.on("repo:leave", ({ owner, repo } = {}) => {
      if (!owner || !repo) return;
      socket.leave(repoRoom(owner, repo));
    });

    socket.on("review:join", async ({ owner, repo, reviewId } = {}) => {
      if (!owner || !repo || !reviewId) return;
      const access = await findAccessibleRepo(socket.data.user, owner, repo);
      if (!access) return;
      const room = reviewRoom(access.repository.id, reviewId);
      socket.join(room);
      joinedReviewRooms.add(room);

      if (socket.data.user) {
        if (!reviewPresence.has(room)) reviewPresence.set(room, new Map());
        reviewPresence.get(room).set(socket.id, {
          id: socket.data.user.id,
          username: socket.data.user.username,
          displayName: socket.data.user.displayName || socket.data.user.username,
          avatarUrl: socket.data.user.avatarUrl || null,
        });
      }
      ioInstance.to(room).emit("presence:update", getPresenceList(reviewPresence, room));
    });

    socket.on("review:leave", ({ repoId, reviewId } = {}) => {
      if (!repoId || !reviewId) return;
      const room = reviewRoom(repoId, reviewId);
      socket.leave(room);
      joinedReviewRooms.delete(room);
      const members = reviewPresence.get(room);
      if (members) {
        members.delete(socket.id);
        if (members.size === 0) reviewPresence.delete(room);
      }
      ioInstance.to(room).emit("presence:update", getPresenceList(reviewPresence, room));
    });

    socket.on("review:typing", ({ repoId, reviewId, isTyping } = {}) => {
      if (!socket.data.user || !repoId || !reviewId) return;
      const room = reviewRoom(repoId, reviewId);
      if (!socket.rooms.has(room)) return;
      socket.to(room).emit("typing:update", {
        userId: socket.data.user.id,
        username: socket.data.user.username,
        displayName: socket.data.user.displayName || socket.data.user.username,
        isTyping: Boolean(isTyping),
      });
    });

    // ---- Yjs CRDT Live Code Editor Rooms ----
    socket.on("editor:join", async ({ owner, repo, branch, filePath } = {}, ack) => {
      try {
        if (!owner || !repo || !branch || !filePath) return ack?.({ error: "Invalid editor room" });
        const access = await findAccessibleRepo(socket.data.user, owner, repo);
        if (!access) return ack?.({ error: "Access denied" });

        const cleanPath = String(filePath).replace(/\\/g, "/").replace(/^\/+/, "");
        const room = editorRoom(access.repository.id, branch, cleanPath);

        if (!editorDocs.has(room)) {
          const doc = new Y.Doc();
          const initialText = await readInitialFileContent(access.repository, branch, cleanPath);
          const yText = doc.getText("content");
          if (initialText) {
            yText.insert(0, initialText);
          }
          editorDocs.set(room, {
            doc,
            members: new Map(),
            canWriteMap: new Map(),
            owner,
            repo,
            branch,
            filePath: cleanPath,
            lastTouched: Date.now(),
          });
        }

        const entry = editorDocs.get(room);
        entry.lastTouched = Date.now();
        entry.canWriteMap.set(socket.id, access.canWrite);

        socket.join(room);
        joinedEditorRooms.add(room);

        if (socket.data.user) {
          entry.members.set(socket.id, {
            id: socket.data.user.id,
            username: socket.data.user.username,
            displayName: socket.data.user.displayName || socket.data.user.username,
            avatarUrl: socket.data.user.avatarUrl || null,
            color: colorForUser(socket.data.user.username),
          });
        }

        const state = Y.encodeStateAsUpdate(entry.doc);
        const memberList = Array.from(entry.members.values());
        ioInstance.to(room).emit("editor:presence", memberList);
        ack?.({
          ok: true,
          canWrite: access.canWrite,
          state: Buffer.from(state).toString("base64"),
          members: memberList,
        });
      } catch (err) {
        ack?.({ error: err.message || "Failed to join editor room" });
      }
    });

    socket.on("editor:update", ({ owner, repo, branch, filePath, repoId, update } = {}) => {
      if (!update || !branch || !filePath) return;
      const cleanPath = String(filePath).replace(/\\/g, "/").replace(/^\/+/, "");
      let room = repoId ? editorRoom(repoId, branch, cleanPath) : null;
      if (!room || !editorDocs.has(room)) {
        room = Array.from(joinedEditorRooms).find((r) => r.endsWith(`:${branch}:${cleanPath}`));
      }
      if (!room || !editorDocs.has(room) || !socket.rooms.has(room)) return;
      const entry = editorDocs.get(room);
      if (!entry.canWriteMap.get(socket.id)) return;

      try {
        const buf = Buffer.from(update, "base64");
        Y.applyUpdate(entry.doc, new Uint8Array(buf));
        entry.lastTouched = Date.now();
        socket.to(room).emit("editor:update", { update, filePath: cleanPath, branch });
      } catch {
        // Ignore malformed CRDT update
      }
    });

    socket.on("editor:awareness", ({ branch, filePath, awareness } = {}) => {
      if (!awareness || !branch || !filePath) return;
      const cleanPath = String(filePath).replace(/\\/g, "/").replace(/^\/+/, "");
      const room = Array.from(joinedEditorRooms).find((r) => r.endsWith(`:${branch}:${cleanPath}`));
      if (!room || !socket.rooms.has(room)) return;
      socket.to(room).emit("editor:awareness", { awareness, filePath: cleanPath, branch });
    });

    socket.on("editor:reset", ({ branch, filePath, content } = {}) => {
      if (!branch || !filePath) return;
      const cleanPath = String(filePath).replace(/\\/g, "/").replace(/^\/+/, "");
      const room = Array.from(joinedEditorRooms).find((r) => r.endsWith(`:${branch}:${cleanPath}`));
      if (!room || !editorDocs.has(room) || !socket.rooms.has(room)) return;
      const entry = editorDocs.get(room);
      if (!entry.canWriteMap.get(socket.id)) return;
      entry.doc.transact(() => {
        const yText = entry.doc.getText("content");
        yText.delete(0, yText.length);
        if (content) yText.insert(0, content);
      });
      const state = Buffer.from(Y.encodeStateAsUpdate(entry.doc)).toString("base64");
      ioInstance.to(room).emit("editor:synced", { state, filePath: cleanPath, branch });
    });

    socket.on("editor:leave", ({ branch, filePath } = {}) => {
      if (!branch || !filePath) return;
      const cleanPath = String(filePath).replace(/\\/g, "/").replace(/^\/+/, "");
      for (const room of Array.from(joinedEditorRooms)) {
        if (room.endsWith(`:${branch}:${cleanPath}`)) {
          leaveEditorRoom(socket, room);
          joinedEditorRooms.delete(room);
        }
      }
    });

    socket.on("disconnect", () => {
      for (const room of joinedReviewRooms) {
        const members = reviewPresence.get(room);
        if (members) {
          members.delete(socket.id);
          if (members.size === 0) reviewPresence.delete(room);
        }
        ioInstance.to(room).emit("presence:update", getPresenceList(reviewPresence, room));
      }
      for (const room of joinedEditorRooms) {
        leaveEditorRoom(socket, room);
      }
    });
  });

  // Periodic cleanup of idle Yjs editor documents
  setInterval(() => {
    const cutoff = Date.now() - 30 * 60 * 1000;
    for (const [room, entry] of editorDocs.entries()) {
      if (entry.members.size === 0 && entry.lastTouched < cutoff) {
        entry.doc.destroy();
        editorDocs.delete(room);
      }
    }
  }, 5 * 60 * 1000).unref();

  return ioInstance;
}

function leaveEditorRoom(socket, room) {
  socket.leave(room);
  const entry = editorDocs.get(room);
  if (!entry) return;
  entry.members.delete(socket.id);
  entry.canWriteMap.delete(socket.id);
  entry.lastTouched = Date.now();
  ioInstance?.to(room).emit("editor:presence", Array.from(entry.members.values()));
}

export function emitRepoEvent(owner, repo, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(repoRoom(owner, repo)).emit(event, payload);
}

export function emitReviewEvent(repoId, reviewId, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(reviewRoom(repoId, reviewId)).emit(event, payload);
}

export function invalidateEditorDoc(repoId, branch, filePath, newCommitHash) {
  const room = editorRoom(repoId, branch, filePath);
  ioInstance?.to(room).emit("editor:committed", { filePath, branch, commitHash: newCommitHash });
}
