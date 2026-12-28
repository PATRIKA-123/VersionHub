import { prisma } from "../lib/prisma.js";

export function requireRepoAccess(requiredRole = "READ") {
  return async (req, res, next) => {
    try {
      const { owner, repo } = req.params;
      if (!owner || !repo) {
        return res.status(400).json({ error: "Owner and repository are required" });
      }

      const repository = await prisma.repository.findFirst({
        where: {
          slug: { equals: repo, mode: "insensitive" },
          OR: [
            { orgId: null, owner: { username: { equals: owner, mode: "insensitive" } } },
            { org: { slug: { equals: owner, mode: "insensitive" } } },
          ],
        },
        include: {
          owner: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
          org: {
            select: {
              id: true,
              name: true,
              slug: true,
              avatarUrl: true,
              members: req.user
                ? { where: { userId: req.user.id }, select: { role: true } }
                : false,
            },
          },
          collaborators: req.user
            ? { where: { userId: req.user.id }, select: { role: true } }
            : false,
        },
      });

      if (!repository) {
        return res.status(404).json({ error: "Repository not found" });
      }

      const isDirectOwner = Boolean(req.user && repository.ownerId === req.user.id);
      const orgRole = repository.org?.members?.[0]?.role || null;
      const isOrgAdmin = orgRole === "OWNER" || orgRole === "ADMIN";
      const collabRole = repository.collaborators?.[0]?.role || null;

      if (isDirectOwner || isOrgAdmin) {
        req.repo = repository;
        req.repoRole = "OWNER";
        return next();
      }

      if (requiredRole === "READ") {
        if (
          repository.isPublic ||
          collabRole === "READ" ||
          collabRole === "WRITE" ||
          Boolean(orgRole)
        ) {
          req.repo = repository;
          req.repoRole = collabRole || (orgRole ? "READ" : "PUBLIC");
          return next();
        }
        return res.status(req.user ? 403 : 401).json({
          error: req.user
            ? "Access denied to private repository"
            : "Authentication required",
        });
      }

      if (requiredRole === "WRITE") {
        if (!req.user) {
          return res.status(401).json({ error: "Authentication required" });
        }
        if (collabRole === "WRITE" || orgRole === "MEMBER") {
          req.repo = repository;
          req.repoRole = "WRITE";
          return next();
        }
        return res.status(403).json({ error: "Write permission required" });
      }

      return res.status(403).json({ error: "Forbidden" });
    } catch (err) {
      console.error("Repo access error:", err);
      return res.status(500).json({ error: "Failed to verify repository access" });
    }
  };
}
