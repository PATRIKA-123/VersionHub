import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";
import { COOKIE_NAME, JWT_SECRET, publicUserSelect } from "../lib/config.js";

async function resolveUserFromRequest(req) {
  // 1. CLI Personal Access Token (Authorization: Bearer vh_...)
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const rawToken = authHeader.slice(7).trim();
    if (!rawToken) return { error: "Invalid access token" };

    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const accessToken = await prisma.accessToken.findUnique({
      where: { tokenHash },
      include: { user: { select: publicUserSelect } },
    });

    if (!accessToken) {
      return { error: "Invalid access token" };
    }

    prisma.accessToken
      .update({
        where: { id: accessToken.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => {});

    return { user: accessToken.user, authType: "token" };
  }

  // 2. Browser JWT Cookie (vh_session)
  const cookieToken = req.cookies?.[COOKIE_NAME];
  if (!cookieToken) {
    return { user: null, authType: null };
  }

  try {
    const payload = jwt.verify(cookieToken, JWT_SECRET);
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: publicUserSelect,
    });
    if (!user) return { error: "User no longer exists" };
    return { user, authType: "cookie" };
  } catch {
    return { error: "Invalid or expired session" };
  }
}

export async function requireAuth(req, res, next) {
  try {
    const result = await resolveUserFromRequest(req);
    if (result.error) {
      return res.status(401).json({ error: result.error });
    }
    if (!result.user) {
      return res.status(401).json({ error: "Authentication required" });
    }
    req.user = result.user;
    req.authType = result.authType;
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired session" });
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const result = await resolveUserFromRequest(req);
    if (result.user) {
      req.user = result.user;
      req.authType = result.authType;
    } else {
      req.user = null;
      req.authType = null;
    }
  } catch {
    req.user = null;
    req.authType = null;
  }
  return next();
}
