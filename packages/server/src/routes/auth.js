import crypto from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { OAuth2Client } from "google-auth-library";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { COOKIE_NAME, IS_PROD, JWT_SECRET, publicUserSelect } from "../lib/config.js";
import {
  buildOtpAuthUri,
  buildQrDataUrl,
  generateBackupCodes,
  generateTotpSecret,
  hashBackupCode,
  verifyTotpCode,
} from "../lib/totp.js";
import { buildAppUrl, sendEmail } from "../lib/mailer.js";
import { isOurGoogleToken } from "../lib/authChecks.js";
import {
  createRateLimiter,
  getClientIp,
  rateLimitMiddleware,
  sendRateLimited,
} from "../lib/rateLimit.js";

const router = Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const FIVE_MINUTES = 5 * 60 * 1000;

const loginIpLimiter = createRateLimiter({ windowMs: FIFTEEN_MINUTES, max: 30 });
const loginAccountLimiter = createRateLimiter({ windowMs: FIFTEEN_MINUTES, max: 10 });
const twoFactorIpLimiter = createRateLimiter({ windowMs: FIFTEEN_MINUTES, max: 15 });
const twoFactorTokenLimiter = createRateLimiter({ windowMs: FIVE_MINUTES, max: 5 });
const registerIpLimiter = createRateLimiter({ windowMs: FIFTEEN_MINUTES, max: 10 });
const forgotPasswordIpLimiter = createRateLimiter({ windowMs: FIFTEEN_MINUTES, max: 5 });

const httpUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (val) => val === "" || /^https?:\/\/.+/i.test(val),
    "URL must start with http:// or https://"
  )
  .nullable()
  .optional();

const avatarUrlSchema = z
  .string()
  .trim()
  .max(150000)
  .refine(
    (val) =>
      val === "" ||
      /^https?:\/\/.+/i.test(val) ||
      /^data:image\/(svg\+xml|png|jpeg|webp);/i.test(val),
    "Avatar must be an http(s) URL or safe image data URI"
  )
  .nullable()
  .optional();

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/, "Invalid username format"),
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  password: z.string().min(8, "Password must be at least 8 characters."),
  displayName: z.string().trim().max(80).optional(),
});

const loginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1).optional(),
  email: z.string().trim().toLowerCase().optional(),
  username: z.string().trim().toLowerCase().optional(),
  password: z.string().min(1, "Password is required"),
});

const profileUpdateSchema = z.object({
  displayName: z.string().trim().max(80).nullable().optional(),
  bio: z.string().trim().max(500).nullable().optional(),
  location: z.string().trim().max(120).nullable().optional(),
  website: httpUrlSchema,
  avatarUrl: avatarUrlSchema,
  techStack: z.array(z.string().trim().min(1).max(32)).max(12).optional(),
});

const preferencesSchema = z.object({
  defaultBranch: z.string().trim().max(60).optional(),
  compactDiffs: z.boolean().optional(),
  reducedMotion: z.boolean().optional(),
  notifyReviews: z.boolean().optional(),
  notifySecurity: z.boolean().optional(),
  notifyDigest: z.boolean().optional(),
});

function setAuthCookie(res, userId) {
  const token = jwt.sign({ userId }, JWT_SECRET, { expiresIn: "7d" });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: IS_PROD,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function hashToken(raw) {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function safeUserFromRow(user) {
  return Object.fromEntries(Object.keys(publicUserSelect).map((k) => [k, user[k]]));
}

async function createAndSendVerificationEmail(user) {
  const rawToken = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await prisma.emailToken.create({
    data: { userId: user.id, type: "VERIFY_EMAIL", tokenHash: hashToken(rawToken), expiresAt },
  });
  const verifyUrl = buildAppUrl(`/verify-email?token=${rawToken}`);
  return sendEmail({
    to: user.email,
    subject: "Verify your VersionHub email",
    text: `Click to verify your email address (expires in 24h): ${verifyUrl}`,
    html: `<p>Welcome to VersionHub!</p><p><a href="${verifyUrl}">Verify your email address</a></p>`,
    previewUrl: verifyUrl,
  });
}

async function resolveGoogleIdentity({ credential, accessToken }) {
  if (credential) {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload?.email_verified) throw new Error("Google email is not verified");
    return {
      googleId: payload?.sub,
      email: payload?.email?.toLowerCase(),
      name: payload?.name,
      picture: payload?.picture || null,
    };
  }

  if (accessToken) {
    // userinfo works for any app's token, so first check who the token was made for
    const check = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    );
    if (!check.ok || !isOurGoogleToken(await check.json(), process.env.GOOGLE_CLIENT_ID)) {
      throw new Error("Google token was not issued to this app");
    }
    const response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) throw new Error("Invalid Google access token");
    const profile = await response.json();
    if (profile.email_verified !== true) throw new Error("Google email is not verified");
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
router.post(
  "/register",
  rateLimitMiddleware({
    limiter: registerIpLimiter,
    message: "Too many registration attempts. Please try again later.",
  }),
  async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid registration data.",
      });
    }

    const { username, email, password, displayName } = parsed.data;
    const existing = await prisma.user.findFirst({
      where: { OR: [{ username }, { email }] },
    });
    if (existing) {
      return res.status(409).json({ error: "Username or email is already taken." });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { username, email, passwordHash, displayName: displayName || username },
      select: publicUserSelect,
    });

    const mailResult = await createAndSendVerificationEmail(user).catch(() => null);
    setAuthCookie(res, user.id);
    return res.status(201).json({
      user,
      verificationPreviewUrl: mailResult?.previewUrl,
    });
  } catch (err) {
    console.error("Register error:", err);
    return res.status(500).json({ error: "Failed to register user." });
  }
});

// POST /api/auth/login — supports 2FA challenge step
router.post(
  "/login",
  rateLimitMiddleware({
    limiter: loginIpLimiter,
    message: "Too many login attempts from this IP. Please try again later.",
  }),
  async (req, res) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Email/username and password are required." });
      }

      const identifier = parsed.data.identifier || parsed.data.email || parsed.data.username || "";
      if (!identifier) {
        return res.status(400).json({ error: "Email/username and password are required." });
      }

      const accountKey = `${getClientIp(req)}:${identifier.slice(0, 120)}`;
      const accountCheck = loginAccountLimiter.check(accountKey);
      if (!accountCheck.allowed) {
        return sendRateLimited(
          res,
          accountCheck,
          "Too many failed login attempts for this account. Please try again later."
        );
      }

      const user = await prisma.user.findFirst({
        where: { OR: [{ email: identifier }, { username: identifier }] },
      });
      if (!user || !user.passwordHash) {
        loginAccountLimiter.consume(accountKey);
        return res.status(401).json({
          error: user && !user.passwordHash ? "This account uses Google sign-in." : "Invalid email or password.",
        });
      }

      const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
      if (!valid) {
        loginAccountLimiter.consume(accountKey);
        return res.status(401).json({ error: "Invalid email or password." });
      }

      loginAccountLimiter.reset(accountKey);

      if (user.twoFactorEnabled && user.twoFactorSecret) {
        const challengeToken = jwt.sign(
          { userId: user.id, type: "2fa_challenge" },
          JWT_SECRET,
          { expiresIn: "5m" }
        );
        return res.json({ requiresTwoFactor: true, challengeToken });
      }

      setAuthCookie(res, user.id);
      return res.json({ user: safeUserFromRow(user) });
    } catch (err) {
      console.error("Login error:", err);
      return res.status(500).json({ error: "Failed to sign in." });
    }
  }
);

// POST /api/auth/2fa/login-verify — finish login using TOTP code or backup code
router.post(
  "/2fa/login-verify",
  rateLimitMiddleware({
    limiter: twoFactorIpLimiter,
    message: "Too many two-factor verification attempts. Please try again later.",
  }),
  async (req, res) => {
    try {
      const challengeToken = req.body?.challengeToken;
      const code = req.body?.code;
      if (typeof challengeToken !== "string" || typeof code !== "string" || !challengeToken || !code.trim()) {
        return res.status(400).json({ error: "Challenge token and code are required." });
      }

      const tokenKey = hashToken(challengeToken);
      const tokenCheck = twoFactorTokenLimiter.check(tokenKey);
      if (!tokenCheck.allowed) {
        return sendRateLimited(
          res,
          tokenCheck,
          "Too many invalid two-factor codes for this sign-in. Please sign in again."
        );
      }

      let payload;
      try {
        payload = jwt.verify(challengeToken, JWT_SECRET);
      } catch {
        return res.status(401).json({ error: "2FA challenge expired. Please sign in again." });
      }
      if (!payload || payload.type !== "2fa_challenge") {
        return res.status(400).json({ error: "Invalid challenge token." });
      }

      const user = await prisma.user.findUnique({ where: { id: payload.userId } });
      if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
        return res.status(401).json({ error: "Two-factor authentication is not active." });
      }

      let verified = verifyTotpCode(user.twoFactorSecret, code);
      let usedBackupHash = null;

      if (!verified) {
        const hashedInput = hashBackupCode(code);
        if (user.twoFactorBackupCodes.includes(hashedInput)) {
          verified = true;
          usedBackupHash = hashedInput;
        }
      }

      if (!verified) {
        twoFactorTokenLimiter.consume(tokenKey);
        return res.status(401).json({ error: "Invalid authenticator or backup code." });
      }

      twoFactorTokenLimiter.reset(tokenKey);

      if (usedBackupHash) {
        await prisma.user.update({
          where: { id: user.id },
          data: {
            twoFactorBackupCodes: user.twoFactorBackupCodes.filter((h) => h !== usedBackupHash),
          },
        });
      }

      setAuthCookie(res, user.id);
      return res.json({ user: safeUserFromRow(user), backupCodeUsed: Boolean(usedBackupHash) });
    } catch (err) {
      console.error("2FA login verify error:", err);
      return res.status(500).json({ error: "Failed to verify two-factor code." });
    }
  }
);

// POST /api/auth/2fa/setup — generate TOTP secret + QR code data URI
router.post("/2fa/setup", requireAuth, async (req, res) => {
  try {
    const secret = generateTotpSecret();
    const otpAuthUri = buildOtpAuthUri({
      secret,
      accountName: req.user.email || req.user.username,
    });
    const qrDataUrl = await buildQrDataUrl(otpAuthUri);

    await prisma.user.update({
      where: { id: req.user.id },
      data: { twoFactorSecret: secret, twoFactorEnabled: false },
    });

    return res.json({ secret, otpAuthUri, qrDataUrl });
  } catch (err) {
    console.error("2FA setup error:", err);
    return res.status(500).json({ error: "Failed to initialize 2FA setup." });
  }
});

// POST /api/auth/2fa/enable — verify code & return one-time backup codes
router.post("/2fa/enable", requireAuth, async (req, res) => {
  try {
    const { code } = req.body;
    const dbUser = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!dbUser?.twoFactorSecret) {
      return res.status(400).json({ error: "Start 2FA setup first." });
    }
    if (!verifyTotpCode(dbUser.twoFactorSecret, code)) {
      return res.status(400).json({ error: "Invalid 6-digit authenticator code." });
    }

    const { plain, hashed } = generateBackupCodes(8);
    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data: { twoFactorEnabled: true, twoFactorBackupCodes: hashed },
      select: publicUserSelect,
    });

    return res.json({ user: updated, backupCodes: plain });
  } catch (err) {
    console.error("2FA enable error:", err);
    return res.status(500).json({ error: "Failed to enable 2FA." });
  }
});

// POST /api/auth/2fa/disable — require current TOTP code or password
router.post("/2fa/disable", requireAuth, async (req, res) => {
  try {
    const { code, password } = req.body;
    const dbUser = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!dbUser?.twoFactorEnabled) {
      return res.status(400).json({ error: "Two-factor authentication is not enabled." });
    }

    let ok = false;
    if (code && dbUser.twoFactorSecret && verifyTotpCode(dbUser.twoFactorSecret, code)) {
      ok = true;
    } else if (password && dbUser.passwordHash && (await bcrypt.compare(password, dbUser.passwordHash))) {
      ok = true;
    }

    if (!ok) {
      return res.status(401).json({ error: "Provide a valid 6-digit code or account password." });
    }

    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data: { twoFactorEnabled: false, twoFactorSecret: null, twoFactorBackupCodes: [] },
      select: publicUserSelect,
    });

    return res.json({ user: updated });
  } catch (err) {
    console.error("2FA disable error:", err);
    return res.status(500).json({ error: "Failed to disable 2FA." });
  }
});

// POST /api/auth/forgot-password
router.post(
  "/forgot-password",
  rateLimitMiddleware({
    limiter: forgotPasswordIpLimiter,
    message: "Too many password reset requests. Please try again later.",
  }),
  async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ error: "Email address is required." });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    let previewUrl;
    if (user) {
      const rawToken = crypto.randomBytes(24).toString("hex");
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await prisma.emailToken.create({
        data: { userId: user.id, type: "RESET_PASSWORD", tokenHash: hashToken(rawToken), expiresAt },
      });
      const resetUrl = buildAppUrl(`/reset-password?token=${rawToken}`);
      const mailRes = await sendEmail({
        to: user.email,
        subject: "Reset your VersionHub password",
        text: `Reset your password (expires in 1 hour): ${resetUrl}`,
        html: `<p>Click to reset your password (valid for 1 hour):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
        previewUrl: resetUrl,
      });
      previewUrl = mailRes.previewUrl;
    }

    return res.json({
      ok: true,
      message: "If that email is registered, a password reset link has been generated.",
      ...(previewUrl ? { devPreviewUrl: previewUrl } : {}),
    });
  } catch (err) {
    console.error("Forgot password error:", err);
    return res.status(500).json({ error: "Failed to process password reset request." });
  }
});

// POST /api/auth/reset-password
router.post("/reset-password", async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password || String(password).length < 8) {
      return res.status(400).json({ error: "Valid token and password (min 8 chars) required." });
    }

    const record = await prisma.emailToken.findUnique({
      where: { tokenHash: hashToken(String(token)) },
    });
    if (!record || record.type !== "RESET_PASSWORD" || record.usedAt || record.expiresAt < new Date()) {
      return res.status(400).json({ error: "Reset link is invalid or expired." });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.userId }, data: { passwordHash, sessionsValidFrom: new Date() } }),
      prisma.emailToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    ]);

    return res.json({ ok: true, message: "Password reset successfully. You can now sign in." });
  } catch (err) {
    console.error("Reset password error:", err);
    return res.status(500).json({ error: "Failed to reset password." });
  }
});

// POST /api/auth/verify-email/send
router.post("/verify-email/send", requireAuth, async (req, res) => {
  try {
    if (req.user.emailVerifiedAt) {
      return res.json({ ok: true, alreadyVerified: true });
    }
    const mailRes = await createAndSendVerificationEmail(req.user);
    return res.json({
      ok: true,
      message: "Verification link sent.",
      ...(mailRes.previewUrl ? { devPreviewUrl: mailRes.previewUrl } : {}),
    });
  } catch (err) {
    console.error("Send verification email error:", err);
    return res.status(500).json({ error: "Failed to send verification email." });
  }
});

// POST /api/auth/verify-email/confirm
router.post("/verify-email/confirm", async (req, res) => {
  try {
    const token = String(req.body.token || "").trim();
    if (!token) {
      return res.status(400).json({ error: "Verification token is required." });
    }

    const record = await prisma.emailToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!record || record.type !== "VERIFY_EMAIL" || record.usedAt || record.expiresAt < new Date()) {
      return res.status(400).json({ error: "Verification link is invalid or expired." });
    }

    const [updatedUser] = await prisma.$transaction([
      prisma.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: new Date() },
        select: publicUserSelect,
      }),
      prisma.emailToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    ]);

    return res.json({ ok: true, user: updatedUser });
  } catch (err) {
    console.error("Verify email error:", err);
    return res.status(500).json({ error: "Failed to verify email." });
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

    const existing =
      (await prisma.user.findUnique({ where: { googleId } })) ||
      (await prisma.user.findUnique({ where: { email } }));
    let user;

    if (existing) {
      if (existing.googleId && existing.googleId !== googleId) {
        return res.status(409).json({ error: "This email is linked to another Google account." });
      }
      const data = { googleId, avatarUrl: existing.avatarUrl || picture };

      // Nobody proved they owned this email, so whoever registered it loses access
      const unproven = !existing.emailVerifiedAt && !existing.googleId;
      if (unproven) {
        Object.assign(data, {
          passwordHash: null,
          twoFactorEnabled: false,
          twoFactorSecret: null,
          twoFactorBackupCodes: [],
          sessionsValidFrom: new Date(),
        });
        await prisma.accessToken.deleteMany({ where: { userId: existing.id } });
      }
      data.emailVerifiedAt = existing.emailVerifiedAt || new Date();

      const updated = await prisma.user.update({ where: { id: existing.id }, data });

      // Google sign-in must not skip two-factor authentication
      if (updated.twoFactorEnabled && updated.twoFactorSecret) {
        const challengeToken = jwt.sign(
          { userId: updated.id, type: "2fa_challenge" },
          JWT_SECRET,
          { expiresIn: "5m" }
        );
        return res.json({ requiresTwoFactor: true, challengeToken });
      }
      user = safeUserFromRow(updated);
    } else {
      const base =
        email.split("@")[0].toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30) || "user";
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
          passwordHash: null,
          displayName: name || username,
          avatarUrl: picture,
          emailVerifiedAt: new Date(),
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
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: "lax", secure: IS_PROD });
  return res.json({ ok: true });
});

// GET /api/auth/me
router.get("/me", requireAuth, async (req, res) => {
  return res.json({ user: req.user });
});

// PATCH /api/auth/profile
router.patch("/profile", requireAuth, async (req, res) => {
  try {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid profile data.",
      });
    }

    const user = await prisma.user.update({
      where: { id: req.user.id },
      data: parsed.data,
      select: publicUserSelect,
    });
    return res.json({ user });
  } catch (err) {
    console.error("Profile update error:", err);
    return res.status(500).json({ error: "Failed to update profile." });
  }
});

// PATCH /api/auth/preferences
router.patch("/preferences", requireAuth, async (req, res) => {
  try {
    const parsed = preferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid preferences payload." });
    }

    const currentPrefs =
      req.user.preferences && typeof req.user.preferences === "object"
        ? req.user.preferences
        : {};
    const merged = { ...currentPrefs, ...parsed.data };

    const user = await prisma.user.update({
      where: { id: req.user.id },
      data: { preferences: merged },
      select: publicUserSelect,
    });
    return res.json({ user, preferences: user.preferences });
  } catch (err) {
    console.error("Preferences update error:", err);
    return res.status(500).json({ error: "Failed to update preferences." });
  }
});

export default router;
