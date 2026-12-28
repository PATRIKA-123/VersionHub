import { prisma } from "./prisma.js";

/**
 * Best-effort notification helper so secondary alerts never break primary actions.
 */
export async function createNotification({
  userId,
  title,
  detail,
  type = "system",
  link = null,
}) {
  if (!userId || !title) return null;
  try {
    return await prisma.notification.create({
      data: {
        userId,
        title: String(title).slice(0, 140),
        detail: String(detail || "").slice(0, 300),
        type,
        link,
      },
    });
  } catch {
    return null;
  }
}
