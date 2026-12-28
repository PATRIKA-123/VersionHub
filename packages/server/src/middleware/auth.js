import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-in-production";

export async function requireAuth(req, res, next) {
  try {
    // 1. CLI Personal Access Token (Authorization: Bearer vh_...)
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const rawToken = authHeader.slice(7).trim();
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

      const accessToken = await prisma.accessToken.findUnique({
        where: { tokenHash },
        include: {
          user: {
            select: {
              id: true,
              username: true,
              email: true,
              displayName: true,
              bio: true,
              location: true,
              website: true,
              avatarUrl: true,
              createdAt: true,
            },
          },
        },
      });

      if (!accessToken) {
        return res.status(401).json({ error: "Invalid access token" });
      }

      prisma.accessToken
        .update({
          where: { id: accessToken.id },
          data: { lastUsedAt: new Date() },
        })
        .catch(() => {});

      req.user = accessToken.user;
      req.authType = "token";
      return next();
    }

    // 2. Browser JWT Cookie (vh_session)
    const cookieToken = req.cookies?.vh_session;
    if (!cookieToken) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const payload = jwt.verify(cookieToken, JWT_SECRET);
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        username: true,
        email: true,
        displayName: true,
        bio: true,
        location: true,
        website: true,
        avatarUrl: true,
        createdAt: true,
      },
    });

    if (!user) {
      return res.status(401).json({ error: "User no longer exists" });
    }

    req.user = user;
    req.authType = "cookie";
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired session" });
  }
}
