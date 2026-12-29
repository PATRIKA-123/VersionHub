import express from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

const INVITE_DAYS = 7;
export const inviteCutoff = () => new Date(Date.now() - INVITE_DAYS * 24 * 60 * 60 * 1000);

// An invite is visible only to the person who was invited
function findMyInvite(req) {
  return prisma.repoInvite.findFirst({
    where: { id: req.params.id, userId: req.user.id, createdAt: { gt: inviteCutoff() } },
    include: { repo: { include: { owner: { select: { username: true } } } } },
  });
}

// Username suggestions while typing (never returns email addresses)
router.get("/suggestions", requireAuth, async (req, res) => {
  try {
    const q = String(req.query.q || "").trim().toLowerCase();
    if (q.length < 2) return res.json({ users: [] });
    const users = await prisma.user.findMany({
      where: { username: { startsWith: q }, id: { not: req.user.id } },
      select: { username: true, displayName: true },
      orderBy: { username: "asc" },
      take: 5,
    });
    return res.json({ users });
  } catch (err) {
    console.error("Suggestion error:", err);
    return res.status(500).json({ error: "Failed to search users" });
  }
});

router.get("/:id", requireAuth, async (req, res) => {
  try {
    const invite = await findMyInvite(req);
    if (!invite) return res.status(404).json({ error: "Invite not found for this account" });
    return res.json({
      owner: invite.repo.owner.username,
      repo: invite.repo.name,
      role: invite.role,
    });
  } catch (err) {
    console.error("Get invite error:", err);
    return res.status(500).json({ error: "Failed to load invite" });
  }
});

router.post("/:id/accept", requireAuth, async (req, res) => {
  try {
    const invite = await findMyInvite(req);
    if (!invite) return res.status(404).json({ error: "Invite not found for this account" });
    const { repoId, userId, role } = invite;
    await prisma.$transaction([
      prisma.collaborator.upsert({
        where: { repoId_userId: { repoId, userId } },
        update: { role },
        create: { repoId, userId, role },
      }),
      prisma.repoInvite.delete({ where: { id: invite.id } }),
    ]);
    return res.json({ owner: invite.repo.owner.username, repo: invite.repo.name });
  } catch (err) {
    console.error("Accept invite error:", err);
    return res.status(500).json({ error: "Failed to accept invite" });
  }
});

router.delete("/:id", requireAuth, async (req, res) => {
  try {
    await prisma.repoInvite.deleteMany({ where: { id: req.params.id, userId: req.user.id } });
    return res.json({ message: "Invite declined" });
  } catch (err) {
    console.error("Decline invite error:", err);
    return res.status(500).json({ error: "Failed to decline invite" });
  }
});

export default router;
