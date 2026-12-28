-- AlterTable
ALTER TABLE "User" ADD COLUMN     "privacyPreferences" JSONB NOT NULL DEFAULT '{}';
