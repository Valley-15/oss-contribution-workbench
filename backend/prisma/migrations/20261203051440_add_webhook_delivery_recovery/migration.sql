-- AlterTable
ALTER TABLE "WebhookDelivery" ADD COLUMN     "lockedAt" TIMESTAMP(3),
ADD COLUMN     "maxAttempts" INTEGER NOT NULL DEFAULT 5;
