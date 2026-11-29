-- CreateEnum
CREATE TYPE "PRWorkflowStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'IN_REVIEW', 'CHANGES_REQUESTED', 'MERGED', 'CLOSED');

-- AlterEnum
ALTER TYPE "ActivityType" ADD VALUE 'PULL_REQUEST_WORKFLOW_UPDATED';

-- AlterTable
ALTER TABLE "PullRequest" ADD COLUMN     "authorLogin" TEXT,
ADD COLUMN     "baseBranch" TEXT,
ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "headBranch" TEXT,
ADD COLUMN     "headRepositoryFullName" TEXT,
ADD COLUMN     "isDraft" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastSyncedAt" TIMESTAMP(3),
ADD COLUMN     "mergedAt" TIMESTAMP(3),
ADD COLUMN     "providerCreatedAt" TIMESTAMP(3),
ADD COLUMN     "providerUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "workflowStatus" "PRWorkflowStatus" NOT NULL DEFAULT 'TODO';

-- CreateIndex
CREATE INDEX "PullRequest_workflowStatus_idx" ON "PullRequest"("workflowStatus");

-- CreateIndex
CREATE INDEX "PullRequest_platformStatus_idx" ON "PullRequest"("platformStatus");
