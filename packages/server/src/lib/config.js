import "dotenv/config";

export const PORT = Number(process.env.PORT) || 5000;
export const NODE_ENV = process.env.NODE_ENV || "development";
export const IS_PROD = NODE_ENV === "production";

const rawSecret = process.env.JWT_SECRET?.trim();
if (IS_PROD && (!rawSecret || rawSecret.length < 32)) {
  throw new Error("JWT_SECRET must be set to a strong secret (>=32 chars) in production.");
}

export const JWT_SECRET = rawSecret || "dev-only-jwt-secret-set-env-in-production";
export const COOKIE_NAME = "vh_session";

export const publicUserSelect = {
  id: true,
  username: true,
  email: true,
  displayName: true,
  bio: true,
  location: true,
  website: true,
  avatarUrl: true,
  techStack: true,
  preferences: true,
  emailVerifiedAt: true,
  twoFactorEnabled: true,
  createdAt: true,
};

export const publicProfileSelect = {
  id: true,
  username: true,
  displayName: true,
  bio: true,
  location: true,
  website: true,
  avatarUrl: true,
  techStack: true,
  createdAt: true,
};
