-- AlterTable
ALTER TABLE "Issue" ADD COLUMN     "assignees" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "authorLogin" TEXT,
ADD COLUMN     "labels" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "lastSyncedAt" TIMESTAMP(3),
ADD COLUMN     "providerCreatedAt" TIMESTAMP(3),
ADD COLUMN     "providerUpdatedAt" TIMESTAMP(3);
