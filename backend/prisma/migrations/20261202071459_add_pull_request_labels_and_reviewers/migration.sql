-- AlterTable
ALTER TABLE "PullRequest" ADD COLUMN     "labels" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "reviewers" TEXT[] DEFAULT ARRAY[]::TEXT[];
