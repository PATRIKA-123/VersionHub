import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";
import { COOKIE_NAME, JWT_SECRET, publicUserSelect } from "../lib/config.js";
import { tokenDenial } from "../lib/tokenScopes.js";
import { isSessionCurrent } from "../lib/authChecks.js";

async function resolveUserFromRequest(req) {
  // 1. CLI / API Personal Access Token (Authorization: Bearer vh_...)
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
    if (accessToken.expiresAt && new Date(accessToken.expiresAt) < new Date()) {
      return { error: "Access token has expired" };
    }

    // Update lastUsedAt asynchronously without overlapping active connection query
    setImmediate(() => {
      prisma.accessToken
        .update({
          where: { id: accessToken.id },
          data: { lastUsedAt: new Date() },
        })
        .catch(() => {});
    });

    return {
      user: accessToken.user,
      authType: "token",
      tokenScopes: accessToken.scopes?.length ? accessToken.scopes : ["repo:read", "repo:write"],
    };
  }

  // 2. Browser JWT Cookie (vh_session)
  const cookieToken = req.cookies?.[COOKIE_NAME];
  if (!cookieToken) {
    return { user: null, authType: null, tokenScopes: null };
  }

  try {
    const payload = jwt.verify(cookieToken, JWT_SECRET);
    if (payload.type === "2fa_challenge") {
      return { error: "Two-factor verification required" };
    }
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { ...publicUserSelect, sessionsValidFrom: true },
    });
    if (!user) return { error: "User no longer exists" };
    const { sessionsValidFrom, ...publicUser } = user;
    if (!isSessionCurrent(payload, sessionsValidFrom)) {
      return { error: "Invalid or expired session" };
    }
    return { user: publicUser, authType: "cookie", tokenScopes: ["*"] };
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
    if (result.authType === "token") {
      const denial = tokenDenial(req.method, req.originalUrl, result.tokenScopes);
      if (denial) return res.status(403).json({ error: denial });
    }
    req.user = result.user;
    req.authType = result.authType;
    req.tokenScopes = result.tokenScopes;
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired session" });
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const result = await resolveUserFromRequest(req);
    const denied =
      result.authType === "token" &&
      tokenDenial(req.method, req.originalUrl, result.tokenScopes);
    // A token without permission is treated like a visitor who is not logged in
    if (result.user && !denied) {
      req.user = result.user;
      req.authType = result.authType;
      req.tokenScopes = result.tokenScopes;
    } else {
      req.user = null;
      req.authType = null;
      req.tokenScopes = null;
    }
  } catch {
    req.user = null;
    req.authType = null;
    req.tokenScopes = null;
  }
  return next();
}

export function requireScope(scope) {
  return (req, res, next) => {
    if (req.authType === "cookie" || req.tokenScopes?.includes("*")) {
      return next();
    }
    if (req.tokenScopes?.includes(scope)) {
      return next();
    }
    return res.status(403).json({
      error: `Access token is missing required scope '${scope}'`,
    });
  };
}
