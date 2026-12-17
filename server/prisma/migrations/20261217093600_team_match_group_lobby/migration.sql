-- Drop old check constraint before dropping split ratio columns
ALTER TABLE "TeamMatch" DROP CONSTRAINT IF EXISTS teammatch_ratio_chk;

-- DropForeignKey
ALTER TABLE "TeamMatch" DROP CONSTRAINT "TeamMatch_bookingId_fkey";

-- DropForeignKey
ALTER TABLE "TeamMatch" DROP CONSTRAINT "TeamMatch_guestUserId_fkey";

-- DropIndex
DROP INDEX "SplitPaymentShare_teamMatchId_teamSide_key";

-- AlterTable SplitPaymentShare (nullable first for safe backfill on existing dev data)
ALTER TABLE "SplitPaymentShare"
  ADD COLUMN "bookingId" INTEGER,
  ADD COLUMN "slots" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "userId" INTEGER,
  ALTER COLUMN "qrCodeUrl" DROP NOT NULL;

UPDATE "SplitPaymentShare" s
SET
  "bookingId" = tm."bookingId",
  "userId" = CASE
    WHEN s."teamSide" = 'GUEST_TEAM' AND tm."guestUserId" IS NOT NULL THEN tm."guestUserId"
    ELSE b."userId"
  END
FROM "TeamMatch" tm
JOIN "Booking" b ON b."id" = tm."bookingId"
WHERE s."teamMatchId" = tm."id";

ALTER TABLE "SplitPaymentShare"
  ALTER COLUMN "bookingId" SET NOT NULL,
  ALTER COLUMN "userId" SET NOT NULL;

-- AlterTable TeamMatch (nullable first for safe backfill on existing dev data)
ALTER TABLE "TeamMatch"
  ADD COLUMN "currentSlots" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "district" VARCHAR(100),
  ADD COLUMN "hostSlots" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "hostUserId" INTEGER,
  ADD COLUMN "matchDate" DATE,
  ADD COLUMN "preferredEndTime" TIME(0),
  ADD COLUMN "preferredStartTime" TIME(0),
  ADD COLUMN "province" VARCHAR(100),
  ADD COLUMN "targetSlots" INTEGER,
  ALTER COLUMN "bookingId" DROP NOT NULL;

UPDATE "TeamMatch" tm
SET
  "hostUserId" = b."userId",
  "province" = v."province",
  "district" = b."district",
  "matchDate" = b."bookingDate",
  "preferredStartTime" = b."startTime",
  "preferredEndTime" = b."endTime",
  "hostSlots" = 1,
  "targetSlots" = 2,
  "currentSlots" = CASE WHEN tm."guestUserId" IS NOT NULL THEN 2 ELSE 1 END
FROM "Booking" b
JOIN "Court" c ON c."id" = b."courtId"
JOIN "Venue" v ON v."id" = c."venueId"
WHERE tm."bookingId" = b."id";

ALTER TABLE "TeamMatch"
  ALTER COLUMN "district" SET NOT NULL,
  ALTER COLUMN "hostUserId" SET NOT NULL,
  ALTER COLUMN "matchDate" SET NOT NULL,
  ALTER COLUMN "preferredEndTime" SET NOT NULL,
  ALTER COLUMN "preferredStartTime" SET NOT NULL,
  ALTER COLUMN "province" SET NOT NULL,
  ALTER COLUMN "targetSlots" SET NOT NULL;

-- CreateTable TeamMatchMember
CREATE TABLE "TeamMatchMember" (
    "id" SERIAL NOT NULL,
    "teamMatchId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "slots" INTEGER NOT NULL DEFAULT 1,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMatchMember_pkey" PRIMARY KEY ("id")
);

-- Backfill existing guestUserId into TeamMatchMember if present
INSERT INTO "TeamMatchMember" ("teamMatchId", "userId", "slots")
SELECT tm."id", tm."guestUserId", 1
FROM "TeamMatch" tm
WHERE tm."guestUserId" IS NOT NULL
  AND tm."guestUserId" <> tm."hostUserId"
ON CONFLICT DO NOTHING;

-- Drop legacy 2-team columns on TeamMatch
ALTER TABLE "TeamMatch"
  DROP COLUMN "guestTeamName",
  DROP COLUMN "guestUserId",
  DROP COLUMN "splitRatioGuest",
  DROP COLUMN "splitRatioHost";

-- CreateIndex
CREATE INDEX "TeamMatchMember_userId_idx" ON "TeamMatchMember"("userId");
CREATE UNIQUE INDEX "TeamMatchMember_teamMatchId_userId_key" ON "TeamMatchMember"("teamMatchId", "userId");
CREATE INDEX "SplitPaymentShare_teamMatchId_idx" ON "SplitPaymentShare"("teamMatchId");
CREATE INDEX "SplitPaymentShare_userId_status_idx" ON "SplitPaymentShare"("userId", "status");
CREATE UNIQUE INDEX "SplitPaymentShare_bookingId_userId_key" ON "SplitPaymentShare"("bookingId", "userId");
CREATE INDEX "TeamMatch_province_district_sportType_status_matchDate_idx" ON "TeamMatch"("province", "district", "sportType", "status", "matchDate");
CREATE INDEX "TeamMatch_hostUserId_idx" ON "TeamMatch"("hostUserId");

-- AddForeignKey
ALTER TABLE "TeamMatch" ADD CONSTRAINT "TeamMatch_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TeamMatch" ADD CONSTRAINT "TeamMatch_hostUserId_fkey" FOREIGN KEY ("hostUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TeamMatchMember" ADD CONSTRAINT "TeamMatchMember_teamMatchId_fkey" FOREIGN KEY ("teamMatchId") REFERENCES "TeamMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeamMatchMember" ADD CONSTRAINT "TeamMatchMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SplitPaymentShare" ADD CONSTRAINT "SplitPaymentShare_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SplitPaymentShare" ADD CONSTRAINT "SplitPaymentShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Custom CHECK constraints (matching server/prisma/custom-constraints.sql)
ALTER TABLE "TeamMatch" ADD CONSTRAINT teammatch_slots_chk
  CHECK ("hostSlots" >= 1 AND "targetSlots" > "hostSlots" AND "currentSlots" BETWEEN "hostSlots" AND "targetSlots");

ALTER TABLE "TeamMatch" ADD CONSTRAINT teammatch_time_chk
  CHECK ("preferredStartTime" < "preferredEndTime");

ALTER TABLE "TeamMatchMember" ADD CONSTRAINT teammatchmember_slots_chk
  CHECK ("slots" >= 1);

ALTER TABLE "SplitPaymentShare" ADD CONSTRAINT splitshare_amount_chk
  CHECK ("shareAmount" >= 0 AND "discountAmount" >= 0 AND "slots" >= 1);
