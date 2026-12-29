CREATE TABLE "RepoInvite" (
  "id" TEXT NOT NULL,
  "repoId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" "CollaboratorRole" NOT NULL DEFAULT 'READ',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RepoInvite_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RepoInvite_repoId_userId_key" ON "RepoInvite"("repoId", "userId");

ALTER TABLE "RepoInvite" ADD CONSTRAINT "RepoInvite_repoId_fkey"
  FOREIGN KEY ("repoId") REFERENCES "Repository"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RepoInvite" ADD CONSTRAINT "RepoInvite_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
