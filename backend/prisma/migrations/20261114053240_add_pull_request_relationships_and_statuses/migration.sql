/*
  Warnings:

  - The `platformStatus` column on the `PullRequest` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "PullRequestPlatformStatus" AS ENUM ('OPEN', 'CLOSED', 'MERGED');

-- CreateEnum
CREATE TYPE "PullRequestReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'CHANGES_REQUESTED', 'COMMENTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ActivityType" ADD VALUE 'PULL_REQUEST_MERGED';
ALTER TYPE "ActivityType" ADD VALUE 'PULL_REQUEST_REVIEWED';

-- AlterTable
ALTER TABLE "PullRequest" ADD COLUMN     "issueId" TEXT,
ADD COLUMN     "reviewStatus" "PullRequestReviewStatus" NOT NULL DEFAULT 'PENDING',
DROP COLUMN "platformStatus",
ADD COLUMN     "platformStatus" "PullRequestPlatformStatus";

-- CreateIndex
CREATE INDEX "ContributionNote_repositoryId_idx" ON "ContributionNote"("repositoryId");

-- CreateIndex
CREATE INDEX "ContributionNote_issueId_idx" ON "ContributionNote"("issueId");

-- CreateIndex
CREATE INDEX "ContributionNote_pullRequestId_idx" ON "ContributionNote"("pullRequestId");

-- CreateIndex
CREATE INDEX "PullRequest_issueId_idx" ON "PullRequest"("issueId");

-- AddForeignKey
ALTER TABLE "PullRequest" ADD CONSTRAINT "PullRequest_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "Issue"("id") ON DELETE SET NULL ON UPDATE CASCADE;
