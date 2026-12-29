import express from "express";
import { prisma } from "../lib/prisma.js";
import { publicProfileSelect } from "../lib/config.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { ensureBareGitRepo } from "../lib/git.js";
import { isValidBranchName } from "../lib/storage.js";

const router = express.Router();

function toSlug(val) {
  return String(val || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function getOrgWithRole(slug, userId) {
  const org = await prisma.organization.findUnique({
    where: { slug: slug.toLowerCase() },
    include: {
      members: {
        include: { user: { select: publicProfileSelect } },
        orderBy: { createdAt: "asc" },
      },
      teams: {
        include: {
          members: { include: { user: { select: publicProfileSelect } } },
        },
        orderBy: { createdAt: "asc" },
      },
      repositories: {
        orderBy: { createdAt: "desc" },
        include: {
          owner: { select: publicProfileSelect },
          _count: { select: { stars: true, forks: true, reviews: true } },
        },
      },
      _count: { select: { members: true, teams: true, repositories: true } },
    },
  });
  if (!org) return null;
  const member = userId ? org.members.find((m) => m.userId === userId) : null;
  return { org, role: member?.role || null };
}

// GET /api/orgs — list orgs the current user belongs to
router.get("/", requireAuth, async (req, res) => {
  try {
    const memberships = await prisma.orgMember.findMany({
      where: { userId: req.user.id },
      include: {
        org: {
          include: {
            _count: { select: { members: true, teams: true, repositories: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return res.json({
      orgs: memberships.map((m) => ({ ...m.org, myRole: m.role })),
    });
  } catch (err) {
    console.error("List orgs error:", err);
    return res.status(500).json({ error: "Failed to load organizations" });
  }
});

// POST /api/orgs — create organization
router.post("/", requireAuth, async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const slug = toSlug(req.body.slug || name);
    const description = String(req.body.description || "").trim();
    const website = String(req.body.website || "").trim() || null;

    if (!name || !slug) {
      return res.status(400).json({ error: "Organization name is required" });
    }
    if (["api", "dashboard", "settings", "tokens", "explore", "orgs", "search", "login", "signup", "profile", "new", "issues", "pull-requests", "discussions", "repositories"].includes(slug)) {
      return res.status(400).json({ error: "That organization slug is reserved" });
    }

    const org = await prisma.organization.create({
      data: {
        name,
        slug,
        description,
        website,
        members: { create: { userId: req.user.id, role: "OWNER" } },
      },
      include: {
        _count: { select: { members: true, teams: true, repositories: true } },
      },
    });

    return res.status(201).json({ org: { ...org, myRole: "OWNER" } });
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(409).json({ error: "An organization with that slug already exists" });
    }
    console.error("Create org error:", err);
    return res.status(500).json({ error: "Failed to create organization" });
  }
});

// GET /api/orgs/:slug
router.get("/:slug", optionalAuth, async (req, res) => {
  try {
    const result = await getOrgWithRole(req.params.slug, req.user?.id);
    if (!result) return res.status(404).json({ error: "Organization not found" });

    const { org, role } = result;
    const visibleRepos = role
      ? org.repositories
      : org.repositories.filter((r) => r.isPublic);

    return res.json({
      org: { ...org, repositories: visibleRepos, myRole: role },
    });
  } catch (err) {
    console.error("Get org error:", err);
    return res.status(500).json({ error: "Failed to load organization" });
  }
});

// PATCH /api/orgs/:slug
router.patch("/:slug", requireAuth, async (req, res) => {
  try {
    const result = await getOrgWithRole(req.params.slug, req.user.id);
    if (!result) return res.status(404).json({ error: "Organization not found" });
    if (!["OWNER", "ADMIN"].includes(result.role)) {
      return res.status(403).json({ error: "Admin permission required" });
    }

    const data = {};
    if (typeof req.body.name === "string" && req.body.name.trim()) data.name = req.body.name.trim();
    if (typeof req.body.description === "string") data.description = req.body.description.trim();
    if (typeof req.body.website === "string") data.website = req.body.website.trim() || null;

    const org = await prisma.organization.update({ where: { id: result.org.id }, data });
    return res.json({ org });
  } catch (err) {
    console.error("Update org error:", err);
    return res.status(500).json({ error: "Failed to update organization" });
  }
});

// POST /api/orgs/:slug/members — add/update member by username
router.post("/:slug/members", requireAuth, async (req, res) => {
  try {
    const result = await getOrgWithRole(req.params.slug, req.user.id);
    if (!result) return res.status(404).json({ error: "Organization not found" });
    if (!["OWNER", "ADMIN"].includes(result.role)) {
      return res.status(403).json({ error: "Admin permission required" });
    }

    const username = String(req.body.username || "").trim().toLowerCase();
    const role = ["OWNER", "ADMIN", "MEMBER"].includes(req.body.role) ? req.body.role : "MEMBER";
    const target = await prisma.user.findUnique({ where: { username } });
    if (!target) return res.status(404).json({ error: `User '${username}' not found` });

    const member = await prisma.orgMember.upsert({
      where: { orgId_userId: { orgId: result.org.id, userId: target.id } },
      update: { role },
      create: { orgId: result.org.id, userId: target.id, role },
      include: { user: { select: publicProfileSelect } },
    });

    return res.status(201).json({ member });
  } catch (err) {
    console.error("Add org member error:", err);
    return res.status(500).json({ error: "Failed to add member" });
  }
});

// DELETE /api/orgs/:slug/members/:username
router.delete("/:slug/members/:username", requireAuth, async (req, res) => {
  try {
    const result = await getOrgWithRole(req.params.slug, req.user.id);
    if (!result) return res.status(404).json({ error: "Organization not found" });
    if (!["OWNER", "ADMIN"].includes(result.role)) {
      return res.status(403).json({ error: "Admin permission required" });
    }

    const target = await prisma.user.findUnique({
      where: { username: req.params.username.toLowerCase() },
    });
    if (!target) return res.status(404).json({ error: "User not found" });

    await prisma.orgMember.delete({
      where: { orgId_userId: { orgId: result.org.id, userId: target.id } },
    });
    return res.json({ ok: true });
  } catch (err) {
    console.error("Remove org member error:", err);
    return res.status(500).json({ error: "Failed to remove member" });
  }
});

// POST /api/orgs/:slug/teams
router.post("/:slug/teams", requireAuth, async (req, res) => {
  try {
    const result = await getOrgWithRole(req.params.slug, req.user.id);
    if (!result) return res.status(404).json({ error: "Organization not found" });
    if (!["OWNER", "ADMIN"].includes(result.role)) {
      return res.status(403).json({ error: "Admin permission required" });
    }

    const name = String(req.body.name || "").trim();
    const slug = toSlug(name);
    if (!name || !slug) return res.status(400).json({ error: "Team name is required" });

    const team = await prisma.team.create({
      data: {
        orgId: result.org.id,
        name,
        slug,
        description: String(req.body.description || "").trim(),
      },
      include: { members: { include: { user: { select: publicProfileSelect } } } },
    });
    return res.status(201).json({ team });
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json({ error: "Team already exists" });
    console.error("Create team error:", err);
    return res.status(500).json({ error: "Failed to create team" });
  }
});

// POST /api/orgs/:slug/teams/:teamId/members
router.post("/:slug/teams/:teamId/members", requireAuth, async (req, res) => {
  try {
    const result = await getOrgWithRole(req.params.slug, req.user.id);
    if (!result) return res.status(404).json({ error: "Organization not found" });
    if (!["OWNER", "ADMIN"].includes(result.role)) {
      return res.status(403).json({ error: "Admin permission required" });
    }

    const username = String(req.body.username || "").trim().toLowerCase();
    const target = await prisma.user.findUnique({ where: { username } });
    if (!target) return res.status(404).json({ error: `User '${username}' not found` });

    const team = await prisma.team.findFirst({
      where: { id: req.params.teamId, orgId: result.org.id },
    });
    if (!team) return res.status(404).json({ error: "Team not found" });

    const member = await prisma.teamMember.upsert({
      where: { teamId_userId: { teamId: team.id, userId: target.id } },
      update: {},
      create: { teamId: team.id, userId: target.id },
      include: { user: { select: publicProfileSelect } },
    });
    return res.status(201).json({ member });
  } catch (err) {
    console.error("Add team member error:", err);
    return res.status(500).json({ error: "Failed to add team member" });
  }
});

// DELETE /api/orgs/:slug/teams/:teamId
router.delete("/:slug/teams/:teamId", requireAuth, async (req, res) => {
  try {
    const result = await getOrgWithRole(req.params.slug, req.user.id);
    if (!result) return res.status(404).json({ error: "Organization not found" });
    if (!["OWNER", "ADMIN"].includes(result.role)) {
      return res.status(403).json({ error: "Admin permission required" });
    }
    await prisma.team.deleteMany({ where: { id: req.params.teamId, orgId: result.org.id } });
    return res.json({ ok: true });
  } catch (err) {
    console.error("Delete team error:", err);
    return res.status(500).json({ error: "Failed to delete team" });
  }
});

// POST /api/orgs/:slug/repos — create a repository owned by the org
router.post("/:slug/repos", requireAuth, async (req, res) => {
  try {
    const result = await getOrgWithRole(req.params.slug, req.user.id);
    if (!result) return res.status(404).json({ error: "Organization not found" });
    if (!result.role) return res.status(403).json({ error: "Organization membership required" });

    const name = String(req.body.name || "").trim();
    const slug = toSlug(name);
    const branchName = String(req.body.defaultBranch || "main").trim() || "main";
    if (!name || !slug) return res.status(400).json({ error: "Repository name is required" });
    if (!isValidBranchName(branchName)) return res.status(400).json({ error: "Invalid default branch name" });

    const repo = await prisma.repository.create({
      data: {
        name,
        slug,
        description: String(req.body.description || "").trim(),
        isPublic: Boolean(req.body.isPublic),
        defaultBranch: branchName,
        ownerId: req.user.id,
        orgId: result.org.id,
        branches: { create: { name: branchName } },
      },
      include: {
        owner: { select: publicProfileSelect },
        org: { select: { id: true, name: true, slug: true } },
        _count: { select: { stars: true, forks: true, reviews: true } },
      },
    });

    try {
      await ensureBareGitRepo(result.org.slug, slug, branchName);
    } catch (gitErr) {
      // Free the name again so the person can retry
      await prisma.repository.delete({ where: { id: repo.id } }).catch(() => {});
      throw gitErr;
    }
    return res.status(201).json({ repo });
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json({ error: "Repository already exists in this org" });
    console.error("Create org repo error:", err);
    return res.status(500).json({ error: "Failed to create org repository" });
  }
});

export default router;
