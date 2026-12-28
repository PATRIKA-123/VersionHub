import express from "express";
import { prisma } from "../lib/prisma.js";
import { publicProfileSelect } from "../lib/config.js";
import { optionalAuth } from "../middleware/auth.js";
import { getGitRepoPath, hasGitRepo, searchCodeInGitRepo } from "../lib/git.js";

const router = express.Router();

// GET /api/search?q=...&type=all|repos|code|issues|prs|commits|users
router.get("/search", optionalAuth, async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const type = String(req.query.type || "all").toLowerCase();
    if (!q) {
      return res.json({ q: "", repos: [], code: [], issues: [], prs: [], commits: [], users: [] });
    }

    const accessFilter = req.user
      ? {
          OR: [
            { isPublic: true },
            { ownerId: req.user.id },
            { collaborators: { some: { userId: req.user.id } } },
            { org: { members: { some: { userId: req.user.id } } } },
          ],
        }
      : { isPublic: true };

    const accessibleRepos = await prisma.repository.findMany({
      where: accessFilter,
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        isPublic: true,
        defaultBranch: true,
        owner: { select: publicProfileSelect },
        org: { select: { slug: true, name: true } },
        _count: { select: { stars: true, forks: true } },
      },
      take: 60,
    });

    const want = (k) => type === "all" || type === k;

    const repos = want("repos")
      ? accessibleRepos
          .filter(
            (r) =>
              r.name.toLowerCase().includes(q.toLowerCase()) ||
              r.slug.toLowerCase().includes(q.toLowerCase()) ||
              (r.description || "").toLowerCase().includes(q.toLowerCase())
          )
          .slice(0, 20)
      : [];

    const code = [];
    if (want("code")) {
      for (const r of accessibleRepos.slice(0, 25)) {
        const ns = r.org?.slug || r.owner.username;
        if (!hasGitRepo(ns, r.slug)) continue;
        const matches = await searchCodeInGitRepo(
          getGitRepoPath(ns, r.slug),
          `refs/heads/${r.defaultBranch || "main"}`,
          q,
          6
        );
        for (const m of matches) {
          code.push({
            repoId: r.id,
            owner: ns,
            slug: r.slug,
            branch: r.defaultBranch || "main",
            path: m.path,
            line: m.line,
            snippet: m.snippet,
          });
        }
        if (code.length >= 40) break;
      }
    }

    const repoIds = accessibleRepos.map((r) => r.id);
    const [issues, prs, commits, users] = await Promise.all([
      want("issues") && repoIds.length
        ? prisma.issue.findMany({
            where: {
              repoId: { in: repoIds },
              OR: [
                { title: { contains: q, mode: "insensitive" } },
                { body: { contains: q, mode: "insensitive" } },
              ],
            },
            include: {
              repo: { select: { slug: true, owner: { select: { username: true } }, org: { select: { slug: true } } } },
              author: { select: publicProfileSelect },
            },
            take: 15,
            orderBy: { createdAt: "desc" },
          })
        : [],
      want("prs") && repoIds.length
        ? prisma.review.findMany({
            where: {
              repoId: { in: repoIds },
              OR: [
                { title: { contains: q, mode: "insensitive" } },
                { description: { contains: q, mode: "insensitive" } },
              ],
            },
            include: {
              repo: { select: { slug: true, owner: { select: { username: true } }, org: { select: { slug: true } } } },
              author: { select: publicProfileSelect },
            },
            take: 15,
            orderBy: { createdAt: "desc" },
          })
        : [],
      want("commits") && repoIds.length
        ? prisma.commit.findMany({
            where: {
              repoId: { in: repoIds },
              message: { contains: q, mode: "insensitive" },
            },
            include: {
              repo: { select: { slug: true, owner: { select: { username: true } }, org: { select: { slug: true } } } },
              author: { select: publicProfileSelect },
            },
            take: 15,
            orderBy: { createdAt: "desc" },
          })
        : [],
      want("users")
        ? prisma.user.findMany({
            where: {
              OR: [
                { username: { contains: q, mode: "insensitive" } },
                { displayName: { contains: q, mode: "insensitive" } },
              ],
            },
            select: publicProfileSelect,
            take: 12,
          })
        : [],
    ]);

    return res.json({ q, repos, code, issues, prs, commits, users });
  } catch (err) {
    console.error("Search error:", err);
    return res.status(500).json({ error: "Search failed" });
  }
});

export default router;
