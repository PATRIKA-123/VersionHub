import { prisma } from "../lib/prisma.js";
export function requireRepoAccess(requiredRole = "READ") {
  return async (req, res, next) => {
    try {
      const { owner, repo } = req.params;

      const repository = await prisma.repository.findFirst({
        where: {
          slug: repo.toLowerCase(),
          owner: { username: owner },
        },
        include: {
          owner: { select: { id: true, username: true } },
          collaborators: req.user
            ? { where: { userId: req.user.id }, select: { role: true } }
            : false,
        },
      });

      if (!repository) {
        return res.status(404).json({ error: "Repository not found" });
      }

      const isOwner = req.user && repository.ownerId === req.user.id;
      const collabRole = repository.collaborators?.[0]?.role || null;

      // Owner always has full access
      if (isOwner) {
        req.repo = repository;
        req.repoRole = "OWNER";
        return next();
      }

      // Check READ access
      if (requiredRole === "READ") {
        if (repository.isPublic || collabRole === "READ" || collabRole === "WRITE") {
          req.repo = repository;
          req.repoRole = collabRole || "PUBLIC";
          return next();
        }
        return res.status(403).json({ error: "Access denied to private repository" });
      }

      // Check WRITE access
      if (requiredRole === "WRITE") {
        if (collabRole === "WRITE") {
          req.repo = repository;
          req.repoRole = "WRITE";
          return next();
        }
        return res.status(403).json({ error: "Write permission required" });
      }

      return res.status(403).json({ error: "Forbidden" });
    } catch (err) {
      return res.status(500).json({ error: "Failed to verify repository access" });
    }
  };
}
