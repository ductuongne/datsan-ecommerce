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
-- 2. VENUE PRODUCT (tồn kho & giá tại sân)
-- ============================================================================
ALTER TABLE "VenueProduct" ADD CONSTRAINT venueproduct_stock_chk
  CHECK ("venueStockQty" >= 0 AND "rentalStockQty" >= 0);

ALTER TABLE "VenueProduct" ADD CONSTRAINT venueproduct_rental_price_chk
  CHECK ("rentalStockQty" = 0 OR "rentalPricePerSlot" IS NOT NULL);

-- ============================================================================
-- 3. SẢN PHẨM & KHO
-- ============================================================================
ALTER TABLE "Product" ADD CONSTRAINT product_rental_online_chk
  CHECK ("businessType" <> 'RENTAL_ONLY' OR "isSellOnline" = false);

ALTER TABLE "Product" ADD CONSTRAINT product_stock_chk
  CHECK ("onlineStockQty" >= 0);

-- ============================================================================
-- 4. ORDER
-- ============================================================================
ALTER TABLE "Order" ADD CONSTRAINT order_total_chk CHECK (
  "finalTotal" = "itemsSubTotal" + "shippingFee" - "voucherDiscount"
  AND "finalTotal" >= 0
);

ALTER TABLE "Order" ADD CONSTRAINT order_pickup_ship_chk
  CHECK ("fulfillmentType" = 'DELIVERY' OR "shippingFee" = 0);

ALTER TABLE "Order" ADD CONSTRAINT order_pickup_venue_chk
  CHECK ("fulfillmentType" <> 'PICKUP_AT_VENUE' OR "venueId" IS NOT NULL);

ALTER TABLE "Order" ADD CONSTRAINT order_delivery_venue_chk
  CHECK ("fulfillmentType" <> 'DELIVERY' OR "venueId" IS NULL);

ALTER TABLE "OrderItem" ADD CONSTRAINT orderitem_qty_chk
  CHECK ("quantity" > 0 AND "rentalSlots" >= 1);

ALTER TABLE "OrderItem" ADD CONSTRAINT orderitem_type_chk
  CHECK ("itemType" = 'RENTAL' OR "rentalSlots" = 1);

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
ALTER TABLE "TeamMatch" ADD CONSTRAINT teammatch_slots_chk
  CHECK ("hostSlots" >= 1 AND "targetSlots" > "hostSlots" AND "currentSlots" BETWEEN "hostSlots" AND "targetSlots");

ALTER TABLE "TeamMatch" ADD CONSTRAINT teammatch_time_chk
  CHECK ("preferredStartTime" < "preferredEndTime");

ALTER TABLE "TeamMatchMember" ADD CONSTRAINT teammatchmember_slots_chk
  CHECK ("slots" >= 1);

ALTER TABLE "SplitPaymentShare" ADD CONSTRAINT splitshare_amount_chk
  CHECK ("shareAmount" >= 0 AND "discountAmount" >= 0 AND "slots" >= 1);

ALTER TABLE "Chat" ADD CONSTRAINT chat_target_chk CHECK (
  ("chatType" = 'VENUE_SUPPORT' AND "venueId" IS NOT NULL AND "shopId" IS NULL) OR
  ("chatType" = 'SHOP_SUPPORT'  AND "shopId"  IS NOT NULL AND "venueId" IS NULL) OR
  ("chatType" = 'AI_ASSISTANT'  AND "venueId" IS NULL     AND "shopId" IS NULL)
);

-- ============================================================================
-- 8. TOÀN VẸN TIỀN TỆ & VÍ NỘI BỘ
-- ============================================================================
ALTER TABLE "User" ADD CONSTRAINT user_wallet_balance_chk
  CHECK ("walletBalance" >= 0);

ALTER TABLE "PaymentTransaction" ADD CONSTRAINT payment_amount_chk
  CHECK ("amount" >= 0);

ALTER TABLE "SplitPaymentShare" ADD CONSTRAINT splitshare_discount_le_share_chk
  CHECK ("discountAmount" <= "shareAmount");

ALTER TABLE "Court" ADD CONSTRAINT court_base_price_chk
  CHECK ("basePricePerHour" >= 0);

ALTER TABLE "Product" ADD CONSTRAINT product_sale_price_chk
  CHECK ("salePrice" >= 0);

ALTER TABLE "Booking" ADD CONSTRAINT booking_nonnegative_money_chk
  CHECK ("courtPrice" >= 0 AND "voucherDiscount" >= 0 AND "platformCommission" >= 0);

ALTER TABLE "Order" ADD CONSTRAINT order_nonnegative_money_chk
  CHECK (
    "itemsSubTotal" >= 0 AND
    "shippingFee" >= 0 AND
    "voucherDiscount" >= 0 AND
    "platformCommission" >= 0
  );

-- ============================================================================
-- 9. TRẢ HÀNG SẢN PHẨM (RETURN REQUEST & DELIVERED WINDOW)
-- ============================================================================
ALTER TABLE "Order" ADD CONSTRAINT order_delivered_at_chk
  CHECK ("status" <> 'DELIVERED' OR "deliveredAt" IS NOT NULL);

ALTER TABLE "ReturnRequest" ADD CONSTRAINT returnrequest_qty_chk
  CHECK ("quantity" > 0);

ALTER TABLE "ReturnRequest" ADD CONSTRAINT returnrequest_refund_chk
  CHECK ("refundAmount" >= 0);

CREATE OR REPLACE FUNCTION check_return_request_valid() RETURNS trigger AS $$
DECLARE
  v_item_qty       INT;
  v_item_type      "OrderItemType";
  v_order_status   "OrderStatus";
  v_total_returned INT;
BEGIN
  IF NEW."status" IN ('REJECTED', 'CANCELLED') THEN
    RETURN NEW;
  END IF;

  SELECT oi."quantity", oi."itemType", o."status"
    INTO v_item_qty, v_item_type, v_order_status
  FROM "OrderItem" oi
  JOIN "Order" o ON o."id" = oi."orderId"
  WHERE oi."id" = NEW."orderItemId"
  FOR NO KEY UPDATE OF oi
  FOR KEY SHARE OF o;

  IF v_item_type <> 'SALE' THEN
    RAISE EXCEPTION 'RETURN_INVALID_TYPE: chi ho tro tra hang cho san pham mua (SALE)'
      USING ERRCODE = '23514';
  END IF;

  IF (TG_OP = 'INSERT' OR OLD."status" IN ('REJECTED', 'CANCELLED')) AND v_order_status <> 'DELIVERED' THEN
    RAISE EXCEPTION 'RETURN_ORDER_NOT_DELIVERED: don hang phai o trang thai DELIVERED de tao yeu cau tra hang'
      USING ERRCODE = '23514';
  END IF;

  SELECT COALESCE(SUM(rr."quantity"), 0)
    INTO v_total_returned
  FROM "ReturnRequest" rr
  WHERE rr."orderItemId" = NEW."orderItemId"
    AND rr."id" <> COALESCE(NEW."id", -1)
    AND rr."status" NOT IN ('REJECTED', 'CANCELLED');

  IF v_total_returned + NEW."quantity" > v_item_qty THEN
    RAISE EXCEPTION 'RETURN_QTY_EXCEEDED: tong so luong tra (%) vuot qua so luong da mua (%)',
      v_total_returned + NEW."quantity", v_item_qty
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER returnrequest_check_valid
  BEFORE INSERT OR UPDATE OF "orderItemId", "quantity", "status" ON "ReturnRequest"
  FOR EACH ROW EXECUTE FUNCTION check_return_request_valid();