/*
  Warnings:

  - A unique constraint covering the columns `[gitlabUserId]` on the table `GitLabConnection` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "GitLabConnection_gitlabUserId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "GitLabConnection_gitlabUserId_key" ON "GitLabConnection"("gitlabUserId");
