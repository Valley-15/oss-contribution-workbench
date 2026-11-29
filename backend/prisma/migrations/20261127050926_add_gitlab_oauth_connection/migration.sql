-- CreateTable
CREATE TABLE "GitLabConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gitlabUserId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "accessTokenEncrypted" TEXT NOT NULL,
    "refreshTokenEncrypted" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GitLabConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GitLabConnection_userId_key" ON "GitLabConnection"("userId");

-- CreateIndex
CREATE INDEX "GitLabConnection_gitlabUserId_idx" ON "GitLabConnection"("gitlabUserId");

-- AddForeignKey
ALTER TABLE "GitLabConnection" ADD CONSTRAINT "GitLabConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
