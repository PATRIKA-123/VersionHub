import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-in-production";
const COOKIE_NAME = "vh_session";
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const publicUserSelect = {
  id: true,
  username: true,
  email: true,
  displayName: true,
  bio: true,
  location: true,
  website: true,
  avatarUrl: true,
  createdAt: true,
};

function setAuthCookie(res, userId) {
  const token = jwt.sign({ userId }, JWT_SECRET, { expiresIn: "7d" });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

async function resolveGoogleIdentity({ credential, accessToken }) {
  if (credential) {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    return {
      googleId: payload?.sub,
      email: payload?.email?.toLowerCase(),
      name: payload?.name,
      picture: payload?.picture || null,
    };
  }

  if (accessToken) {
    const response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      throw new Error("Invalid Google access token");
    }
    const profile = await response.json();
    return {
      googleId: profile?.sub,
      email: profile?.email?.toLowerCase(),
      name: profile?.name,
      picture: profile?.picture || null,
    };
  }

  return null;
}

// POST /api/auth/register
router.post("/register", async (req, res) => {
  try {
    const { username, email, password, displayName } = req.body;
    if (!username || !email || !password) {
      return res.status(400).json({ error: "Username, email, and password are required." });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ username: username.toLowerCase() }, { email: email.toLowerCase() }],
      },
    });
    if (existing) {
      return res.status(409).json({ error: "Username or email is already taken." });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        username: username.toLowerCase(),
        email: email.toLowerCase(),
        passwordHash,
        displayName: displayName || username,
      },
      select: publicUserSelect,
    });

    setAuthCookie(res, user.id);
    return res.status(201).json({ user });
  } catch (err) {
    console.error("Register error:", err);
    return res.status(500).json({ error: "Failed to register user." });
  }
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  try {
    const identifier = (req.body.email || req.body.username || req.body.identifier || "")
      .trim()
      .toLowerCase();
    const { password } = req.body;

    if (!identifier || !password) {
      return res.status(400).json({ error: "Email/username and password are required." });
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ email: identifier }, { username: identifier }],
      },
    });
    if (!user || !user.passwordHash) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    setAuthCookie(res, user.id);
    const { passwordHash, ...safeUser } = user;
    return res.json({ user: safeUser });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ error: "Failed to sign in." });
  }
});

// POST /api/auth/google
router.post("/google", async (req, res) => {
  try {
    const credential = req.body.credential;
    const accessToken = req.body.accessToken || req.body.access_token;

    if (!credential && !accessToken) {
      return res.status(400).json({ error: "Missing Google credential or access token." });
    }

    const identity = await resolveGoogleIdentity({ credential, accessToken });
    if (!identity?.email || !identity?.googleId) {
      return res.status(400).json({ error: "Google account did not provide an email." });
    }

    const { email, googleId, name, picture } = identity;

    let user = await prisma.user.findFirst({
      where: { OR: [{ googleId }, { email }] },
      select: publicUserSelect,
    });

    if (user) {
      const existingAuth = await prisma.user.findUnique({
        where: { id: user.id },
        select: { googleId: true, avatarUrl: true },
      });
      if (!existingAuth?.googleId) {
        user = await prisma.user.update({
          where: { id: user.id },
          data: {
            googleId,
            avatarUrl: existingAuth?.avatarUrl || picture,
          },
          select: publicUserSelect,
        });
      }
    } else {
      const base =
        email
          .split("@")[0]
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, "")
          .slice(0, 30) || "user";

      let username = base;
      let suffix = 1;
      while (await prisma.user.findUnique({ where: { username } })) {
        username = `${base}-${suffix++}`;
      }

      user = await prisma.user.create({
        data: {
          username,
          email,
          googleId,
          displayName: name || username,
          avatarUrl: picture,
        },
        select: publicUserSelect,
      });
    }

    setAuthCookie(res, user.id);
    return res.json({ user });
  } catch (err) {
    console.error("Google auth error:", err);
    return res.status(401).json({ error: "Google sign-in failed. Please try again." });
  }
});

// POST /api/auth/logout
router.post("/logout", (_req, res) => {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return res.json({ ok: true });
});

// GET /api/auth/me
router.get("/me", requireAuth, async (req, res) => {
  return res.json({ user: req.user });
});

// PATCH /api/auth/profile
router.patch("/profile", requireAuth, async (req, res) => {
  try {
    const { displayName, bio, location, website, avatarUrl } = req.body;
    const user = await prisma.user.update({
      where: { id: req.user.id },
      data: { displayName, bio, location, website, avatarUrl },
      select: publicUserSelect,
    });
    return res.json({ user });
  } catch (err) {
    console.error("Profile update error:", err);
    return res.status(500).json({ error: "Failed to update profile." });
  }
});

export default router;
