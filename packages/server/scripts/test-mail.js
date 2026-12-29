// Usage: npm run mail:test -- you@example.com
import "dotenv/config";
import { isSmtpConfigured, sendEmail } from "../src/lib/mailer.js";

const to = process.argv[2];
if (!to || !isSmtpConfigured()) {
  console.error(to ? "SMTP_HOST is missing in .env" : "Usage: npm run mail:test -- you@example.com");
  process.exit(1);
}

try {
  await sendEmail({ to, subject: "VersionHub test email", text: "SMTP is working." });
  console.log(`Sent to ${to}. Check the inbox and spam folder.`);
} catch (err) {
  console.error("Sending failed:", err.message);
  process.exit(1);
}
