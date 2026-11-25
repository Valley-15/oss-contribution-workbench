/*
  Warnings:

  - The values [ISSUE_CREATED,PULL_REQUEST_CREATED] on the enum `ActivityType` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;

ALTER TYPE "ActivityType"
RENAME VALUE 'ISSUE_CREATED' TO 'ISSUE_TRACKED';

ALTER TYPE "ActivityType"
RENAME VALUE 'PULL_REQUEST_CREATED' TO 'PULL_REQUEST_TRACKED';

COMMIT;
