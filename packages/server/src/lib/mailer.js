import nodemailer from "nodemailer";
import { IS_PROD } from "./config.js";

const APP_URL = (
  process.env.APP_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  process.env.CORS_ORIGIN?.split(",")[0] ||
  "http://localhost:5173"
)
  .trim()
  .replace(/^["']|["']$/g, "")
  .replace(/\/+$/, "");

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (!process.env.SMTP_HOST) return null;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === "true",
    auth:
      process.env.SMTP_USER && process.env.SMTP_PASS
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
  });
  return transporter;
}

export function buildAppUrl(pathWithQuery) {
  return `${APP_URL}${pathWithQuery.startsWith("/") ? "" : "/"}${pathWithQuery}`;
}

export function isSmtpConfigured() {
  return Boolean(process.env.SMTP_HOST);
}

export async function sendEmail({ to, subject, text, html, previewUrl }) {
  const client = getTransporter();
  if (!client) {
    console.log(`[mail:dev] To: ${to} | Subject: ${subject}\n${text}`);
    return {
      sent: false,
      mode: "dev-console",
      previewUrl: IS_PROD ? undefined : previewUrl,
    };
  }

  await client.sendMail({
    from: process.env.SMTP_FROM || "VersionHub <noreply@versionhub.local>",
    to,
    subject,
    text,
    html,
  });
  return { sent: true, mode: "smtp" };
}
