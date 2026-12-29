import "dotenv/config";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import gitHttpRoutes from "./routes/gitHttp.js";
import authRoutes from "./routes/auth.js";
import tokenRoutes from "./routes/token.js";
import orgRoutes from "./routes/orgs.js";
import repoRoutes from "./routes/repo.js";
import inviteRoutes from "./routes/invites.js";
import platformRoutes from "./routes/platform.js";
import syncRoutes from "./routes/sync.js";
import reviewRoutes from "./routes/reviews.js";
import issueRoutes from "./routes/issues.js";
import discussionRoutes from "./routes/discussions.js";
import editorRoutes from "./routes/editor.js";
import workspaceRoutes from "./routes/workspace.js";
import searchRoutes from "./routes/search.js";
import commitRoutes from "./routes/commit.js";
import { PORT } from "./lib/config.js";
import { initRealtime } from "./lib/realtime.js";
import { seedDemoRepoIfMissing } from "./lib/demoSeed.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIST_DIR = path.resolve(__dirname, "../../web/dist");

const app = express();
const httpServer = http.createServer(app);

// Honor X-Forwarded-For behind Render / reverse proxies so rate limiting uses visitor IPs
app.set("trust proxy", 1);

const allowedOrigins = Array.from(
  new Set(
    [
      ...(process.env.CORS_ORIGIN || "http://localhost:5173").split(","),
      process.env.APP_URL || "",
      process.env.RENDER_EXTERNAL_URL || "",
    ]
      .map((o) => o.trim().replace(/^["']|["']$/g, "").replace(/\/+$/, ""))
      .filter(Boolean)
  )
);

// Real-time Socket.IO layer (repo updates, PR rooms, Yjs collaborative code editor)
initRealtime(httpServer, allowedOrigins);

// Internal JSON parser only for Git pre-receive hook callback
app.use("/api/internal", express.json());

// Real Git Smart HTTP transport — MUST stay before global express.json() so raw packfiles stream untouched
app.use("/", gitHttpRoutes);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: "25mb" }));
app.use(cookieParser());

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "VersionHub API",
    features: [
      "git-http",
      "forks",
      "prs",
      "issues",
      "discussions",
      "orgs",
      "branch-protection",
      "webhooks",
      "ci-checks",
      "stars",
      "code-search",
      "yjs-editor",
      "2fa-totp",
      "email-tokens",
      "scoped-pats",
      "realtime",
    ],
  });
});

// REST API routes
app.use("/api/auth", authRoutes);
app.use("/api/tokens", tokenRoutes);
app.use("/api/orgs", orgRoutes);
app.use("/api/repos", repoRoutes);
app.use("/api/invites", inviteRoutes);
app.use("/api/repos", platformRoutes);
app.use("/api/repos", syncRoutes);
app.use("/api/repos", reviewRoutes);
app.use("/api/repos", issueRoutes);
app.use("/api/repos", discussionRoutes);
app.use("/api/repos", editorRoutes);
app.use("/api", searchRoutes);
app.use("/api", workspaceRoutes);
app.use("/api", commitRoutes);

// Return JSON 404 for unknown API routes (never fall through to SPA index.html)
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API route not found" });
});

// Single-service production hosting: serve built React frontend from packages/web/dist
if (fs.existsSync(path.join(WEB_DIST_DIR, "index.html"))) {
  app.use(express.static(WEB_DIST_DIR));

  // Express 5-safe SPA fallback (avoids app.get("*") path-to-regexp error)
  app.use((req, res, next) => {
    if (req.method !== "GET") return next();
    if (req.path.startsWith("/socket.io") || req.path.startsWith("/assets/")) return next();
    if (/\.git(\/|$)/i.test(req.path)) return next();
    if (!req.accepts("html")) return next();
    return res.sendFile(path.join(WEB_DIST_DIR, "index.html"));
  });
}

// Error handler
app.use((err, _req, res, _next) => {
  if (err?.message === "Not allowed by CORS") {
    return res.status(403).json({ error: err.message });
  }
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON payload" });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ error: "Payload too large" });
  }
  console.error("Unhandled server error:", err);
  return res.status(500).json({ error: "Internal server error" });
});

httpServer.listen(PORT, () => {
  console.log(
    `VersionHub server running on http://localhost:${PORT} (REST + Git Smart HTTP + Socket.IO + Yjs)`
  );
  if (process.env.AUTO_SEED_DEMO === "true") {
    seedDemoRepoIfMissing().catch((err) => {
      console.error("[demo-seed] Failed to seed showcase repository:", err?.message || err);
    });
  }
});
