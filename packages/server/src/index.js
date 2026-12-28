import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import authRoutes from "./routes/auth.js";
import tokenRoutes from "./routes/token.js";
import repoRoutes from "./routes/repo.js";
import syncRoutes from "./routes/sync.js";
import reviewRoutes from "./routes/reviews.js";
import commitRoutes from "./routes/commit.js";
import { PORT } from "./lib/config.js";

const app = express();

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim().replace(/^["']|["']$/g, ""))
  .filter(Boolean);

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
  res.json({ status: "ok", service: "VersionHub API" });
});

// Routes (no overlapping handlers)
app.use("/api/auth", authRoutes);
app.use("/api/tokens", tokenRoutes);
app.use("/api/repos", repoRoutes);   // CRUD, settings, delete, branches, collaborators
app.use("/api/repos", syncRoutes);   // push, pull, tree/:branch, blob/:hash, integrity
app.use("/api/repos", reviewRoutes); // reviews & comments
app.use("/api", commitRoutes);       // /repos/:owner/:repo/commits, /commit/:hash, /users/:username/*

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

app.listen(PORT, () => {
  console.log(`VersionHub server running on http://localhost:${PORT}`);
});
