import express from "express";
import crypto from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

function hashToken(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

const tokenSelect = {
  id: true,
  name: true,
  lastUsedAt: true,
  createdAt: true,
};

// GET /api/tokens
router.get("/", requireAuth, async (req, res) => {
  try {
    const tokens = await prisma.accessToken.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: "desc" },
      select: tokenSelect,
    });
    return res.json({ tokens });
  } catch (err) {
    console.error("List tokens error:", err);
    return res.status(500).json({ error: "Failed to list access tokens" });
  }
});

// POST /api/tokens
router.post("/", requireAuth, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: "Token name is required" });
    }

    const rawToken = `vh_${crypto.randomBytes(24).toString("hex")}`;
    const tokenHash = hashToken(rawToken);

    const token = await prisma.accessToken.create({
      data: {
        userId: req.user.id,
        name: String(name).trim().slice(0, 100),
        tokenHash,
      },
      select: tokenSelect,
    });

    return res.status(201).json({
      token,
      plainToken: rawToken,
    });
  } catch (err) {
    console.error("Create token error:", err);
    return res.status(500).json({ error: "Failed to create access token" });
  }
});

// DELETE /api/tokens/:id
router.delete("/:id", requireAuth, async (req, res) => {
  try {
    const existing = await prisma.accessToken.findUnique({
      where: { id: req.params.id },
    });

    if (!existing || existing.userId !== req.user.id) {
      return res.status(404).json({ error: "Token not found" });
    }

    await prisma.accessToken.delete({ where: { id: req.params.id } });
    return res.json({ ok: true, message: "Token revoked" });
  } catch (err) {
    console.error("Delete token error:", err);
    return res.status(500).json({ error: "Failed to revoke access token" });
  }
});

export default router;
