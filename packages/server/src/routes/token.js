import express from "express";
import crypto from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

// Helper: hash raw token with SHA-256 before storing or comparing
function hashToken(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

// GET /api/tokens — list current user's tokens (never returns raw token or hash)
router.get("/", requireAuth, async (req, res) => {
  try {
    const tokens = await prisma.accessToken.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        createdAt: true,
      },
    });

    return res.json({ tokens });
  } catch (err) {
    console.error("List tokens error:", err);
    return res.status(500).json({ error: "Failed to list access tokens" });
  }
});

// POST /api/tokens — generate a new Personal Access Token (shown only once)
router.post("/", requireAuth, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: "Token name is required" });
    }

    const rawToken = `vh_${crypto.randomBytes(24).toString("hex")}`;
    const tokenHash = hashToken(rawToken);

    const token = await prisma.accessToken.create({
      data: {
        userId: req.user.id,
        name: name.trim(),
        tokenHash,
      },
      select: {
        id: true,
        name: true,
        createdAt: true,
      },
    });

    return res.status(201).json({
      token,
      plainToken: rawToken, // display once on frontend
    });
  } catch (err) {
    console.error("Create token error:", err);
    return res.status(500).json({ error: "Failed to create access token" });
  }
});

// DELETE /api/tokens/:id — revoke a token (owner only)
router.delete("/:id", requireAuth, async (req, res) => {
  try {
    const existing = await prisma.accessToken.findUnique({
      where: { id: req.params.id },
    });

    if (!existing || existing.userId !== req.user.id) {
      return res.status(404).json({ error: "Token not found" });
    }

    await prisma.accessToken.delete({
      where: { id: req.params.id },
    });

    return res.json({ ok: true, message: "Token revoked" });
  } catch (err) {
    console.error("Delete token error:", err);
    return res.status(500).json({ error: "Failed to revoke access token" });
  }
});

export default router;
