import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import authRoutes from "./routes/auth.js";
import tokenRoutes from "./routes/token.js";
import syncRoutes from "./routes/sync.js";
import repoRoutes from "./routes/repo.js";
import commitRoutes from "./routes/commit.js";
import reviewRoutes from "./routes/reviews.js";

const app = express();
const PORT = process.env.PORT || 5000;

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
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
app.use(express.json());
app.use(cookieParser());

// Health check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "VersionHub API" });
});

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/tokens", tokenRoutes);
app.use("/api/repos", repoRoutes);    // repo CRUD, settings, delete, branches, collaborators
app.use("/api/repos", syncRoutes);    // push, pull, commits/:branch, tree, blob
app.use("/api/repos", reviewRoutes);  // merge requests / code reviews & comments
app.use("/api", commitRoutes);        // /users/:username/contributions & /repos/:owner/:repo/commit-details/:hash

app.listen(PORT, () => {
  console.log(`VersionHub server running on http://localhost:${PORT}`);
});
