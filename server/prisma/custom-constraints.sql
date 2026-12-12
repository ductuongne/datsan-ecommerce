-- Ràng buộc bổ sung cho schema.prisma. Cách dùng: xem README.md

-- ============================================================================
-- 1. BOOKING
-- ============================================================================
CREATE OR REPLACE FUNCTION check_booking_overlap() RETURNS trigger AS $$
BEGIN
  IF NEW."status" = 'CANCELLED' THEN
    RETURN NEW;
  END IF;

  PERFORM 1 FROM "Court" WHERE "id" = NEW."courtId" FOR NO KEY UPDATE;

  IF EXISTS (
    SELECT 1 FROM "Booking" b
    WHERE b."courtId" = NEW."courtId"
      AND b."id" <> COALESCE(NEW."id", -1)
      AND b."status" <> 'CANCELLED'
      AND b."bookingDate" = NEW."bookingDate"
      AND b."startTime" < NEW."endTime"
      AND b."endTime" > NEW."startTime"
  ) THEN
    RAISE EXCEPTION 'BOOKING_OVERLAP: court % da co lich trong khung gio nay', NEW."courtId"
      USING ERRCODE = '23P01';
  END IF;

  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER booking_check_overlap
  BEFORE INSERT OR UPDATE OF "courtId", "bookingDate", "startTime", "endTime", "status" ON "Booking"
  FOR EACH ROW EXECUTE FUNCTION check_booking_overlap();

ALTER TABLE "Booking" ADD CONSTRAINT booking_time_chk
  CHECK ("endTime" > "startTime");

ALTER TABLE "Booking" ADD CONSTRAINT booking_amount_chk
  CHECK ("finalAmount" = "courtPrice" - "voucherDiscount" AND "finalAmount" >= 0);

CREATE OR REPLACE FUNCTION sync_booking_denorm() RETURNS trigger AS $$
BEGIN
  SELECT v."district", c."sportType"
    INTO NEW."district", NEW."sportType"
  FROM "Court" c JOIN "Venue" v ON v."id" = c."venueId"
  WHERE c."id" = NEW."courtId";
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER booking_sync_denorm
  BEFORE INSERT OR UPDATE OF "courtId" ON "Booking"
  FOR EACH ROW EXECUTE FUNCTION sync_booking_denorm();

-- ============================================================================
-- 2. SHOP ↔ VENUE
-- ============================================================================
ALTER TABLE "Shop" ADD CONSTRAINT shop_type_venue_chk CHECK (
  ("shopType" = 'VENUE_SHOP'      AND "venueId" IS NOT NULL) OR
  ("shopType" = 'STANDALONE_SHOP' AND "venueId" IS NULL)
);

CREATE OR REPLACE FUNCTION check_venue_shop_owner() RETURNS trigger AS $$
BEGIN
  IF NEW."venueId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "Venue" WHERE "id" = NEW."venueId" AND "ownerId" = NEW."ownerId"
  ) THEN
    RAISE EXCEPTION 'Owner của VENUE_SHOP phải trùng owner của Venue (venueId=%)', NEW."venueId";
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER shop_check_owner
  BEFORE INSERT OR UPDATE OF "venueId", "ownerId" ON "Shop"
  FOR EACH ROW EXECUTE FUNCTION check_venue_shop_owner();

-- ============================================================================
-- 3. SẢN PHẨM & KHO
-- ============================================================================
ALTER TABLE "Product" ADD CONSTRAINT product_rental_scope_chk
  CHECK ("businessType" <> 'RENTAL_ONLY' OR "listingScope" = 'VENUE_ONLY');

ALTER TABLE "ProductVariant" ADD CONSTRAINT variant_stock_chk
  CHECK ("saleStockQty" >= 0);

ALTER TABLE "ProductVariant" ADD CONSTRAINT variant_rental_qty_chk
  CHECK ("availableRentalQty" BETWEEN 0 AND "totalRentalQty");

-- ============================================================================
-- 4. ORDER
-- ============================================================================
ALTER TABLE "Order" ADD CONSTRAINT order_total_chk CHECK (
  "finalTotal" = "itemsSubTotal" + "shippingFee" + "depositTotal" - "voucherDiscount"
  AND "finalTotal" >= 0
);

ALTER TABLE "Order" ADD CONSTRAINT order_pickup_ship_chk
  CHECK ("fulfillmentType" = 'DELIVERY' OR "shippingFee" = 0);

ALTER TABLE "OrderItem" ADD CONSTRAINT orderitem_qty_chk
  CHECK ("quantity" > 0 AND "rentalSlots" >= 1);

ALTER TABLE "OrderItem" ADD CONSTRAINT orderitem_type_chk CHECK (
  ("itemType" = 'SALE'   AND "rentalReturnStatus" = 'NOT_APPLICABLE' AND "rentalSlots" = 1) OR
  ("itemType" = 'RENTAL' AND "rentalReturnStatus" <> 'NOT_APPLICABLE')
);

-- ============================================================================
-- 5. REVIEW
-- ============================================================================
ALTER TABLE "Review" ADD CONSTRAINT review_target_chk
  CHECK (("venueId" IS NOT NULL)::int + ("productId" IS NOT NULL)::int = 1);

ALTER TABLE "Review" ADD CONSTRAINT review_proof_chk CHECK (
  ("bookingId"   IS NULL OR "venueId"   IS NOT NULL) AND
  ("orderItemId" IS NULL OR "productId" IS NOT NULL)
);

ALTER TABLE "Review" ADD CONSTRAINT review_rating_chk
  CHECK ("rating" BETWEEN 1 AND 5);

-- ============================================================================
-- 6. VOUCHER
-- ============================================================================
ALTER TABLE "Voucher" ADD CONSTRAINT voucher_value_chk CHECK (
  "discountValue" > 0 AND
  ("discountType" <> 'PERCENTAGE' OR "discountValue" <= 100)
);

ALTER TABLE "Voucher" ADD CONSTRAINT voucher_quota_chk
  CHECK ("usedCount" BETWEEN 0 AND "totalUsageLimit");

ALTER TABLE "Voucher" ADD CONSTRAINT voucher_date_chk
  CHECK ("endDate" > "startDate");

ALTER TABLE "VoucherRedemption" ADD CONSTRAINT redemption_target_chk CHECK (
  ("bookingId" IS NOT NULL)::int +
  ("orderId" IS NOT NULL)::int +
  ("splitShareId" IS NOT NULL)::int = 1
);

-- ============================================================================
-- 7. GHÉP ĐỘI & CHAT
-- ============================================================================
ALTER TABLE "TeamMatch" ADD CONSTRAINT teammatch_ratio_chk
  CHECK ("splitRatioHost" + "splitRatioGuest" = 100
         AND "splitRatioHost" BETWEEN 0 AND 100);

ALTER TABLE "Chat" ADD CONSTRAINT chat_target_chk CHECK (
  ("chatType" = 'VENUE_SUPPORT' AND "venueId" IS NOT NULL AND "shopId" IS NULL) OR
  ("chatType" = 'SHOP_SUPPORT'  AND "shopId"  IS NOT NULL AND "venueId" IS NULL) OR
  ("chatType" = 'AI_ASSISTANT'  AND "venueId" IS NULL     AND "shopId" IS NULL)
);