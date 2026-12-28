import express from "express";
import crypto from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();
const ALLOWED_SCOPES = ["repo:read", "repo:write", "admin:org", "workflow"];

function hashToken(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

const tokenSelect = {
  id: true,
  name: true,
  prefix: true,
  scopes: true,
  expiresAt: true,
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
    return res.json({ tokens, availableScopes: ALLOWED_SCOPES });
  } catch (err) {
    console.error("List tokens error:", err);
    return res.status(500).json({ error: "Failed to list access tokens" });
  }
});

// POST /api/tokens — scoped & expiring PATs
router.post("/", requireAuth, async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    if (!name) {
      return res.status(400).json({ error: "Token name is required" });
    }

    const rawScopes = Array.isArray(req.body.scopes)
      ? req.body.scopes.filter((s) => ALLOWED_SCOPES.includes(s))
      : ["repo:read", "repo:write"];
    const scopes = rawScopes.length > 0 ? Array.from(new Set(rawScopes)) : ["repo:read"];

    let expiresAt = null;
    if (req.body.expiresInDays && Number(req.body.expiresInDays) > 0) {
      const days = Math.min(3650, Math.max(1, Number(req.body.expiresInDays)));
      expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    }

    const rawToken = `vh_${crypto.randomBytes(24).toString("hex")}`;
    const prefix = rawToken.slice(0, 10) + "...";

    const token = await prisma.accessToken.create({
      data: {
        userId: req.user.id,
        name: name.slice(0, 100),
        prefix,
        tokenHash: hashToken(rawToken),
        scopes,
        expiresAt,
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
    const existing = await prisma.accessToken.findUnique({ where: { id: req.params.id } });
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
