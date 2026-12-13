# Backend Rules - DatSanVN (`server/`)

## 1. Kiến trúc Express 5 Modular & Chuẩn API
- Entrypoint: `server/src/app.ts` + `server/src/server.ts`. Kết nối DB duy nhất qua `prisma` (`server/src/database/prisma.ts`) và Redis qua `redisClient` (`server/src/database/redis.ts`).
- Tổ chức 8 cụm module tại `server/src/modules/`: `booking-o2o`, `match-payment`, `marketplace` (gồm `shop`, `category`, `product`, `venue-product`, `cart`, `order`), `engage-promo`, `ai`, `identity`, `seo-analytics`, `upload`.
- Luồng xử lý request: Rate Limit (`strictAuthLimiter`, `otpLimiter`, `generalApiLimiter`) -> Guards (`requireAuth`/`optionalAuth`, `roleGuard`/`requireAdmin`/`requirePartnerOrAdmin`, `requireOwnership`, `vietQrWebhookGuard`) -> `validateRequest` (Zod 4) -> `Controller` (chỉ nhận input, gọi đúng 1 hàm Service, trả response qua `sendSuccess`/`sendPaginated`) -> `Service` (nghiệp vụ, kiểm tra ABAC/IDOR, transaction) -> `Repo` -> `auditAction` / `errorFilter` (cấm lộ stack trace hoặc raw Prisma error).
- Format JSON thống nhất: `{ data: ..., meta?: ... }` khi thành công; `{ error: { code: "...", message: "...", details?: ... } }` khi lỗi.
- **Công thức tiền tệ `BigInt` (khớp `CHECK` DB):**
  - Dòng `RENTAL`: `unitPrice * quantity * rentalSlots`; dòng `SALE`: `unitPrice * quantity` (`rentalSlots = 1`).
  - `Order.finalTotal = itemsSubTotal + shippingFee - voucherDiscount` (`shippingFee = 0` nếu `PICKUP_AT_VENUE`, đồng giá nếu `DELIVERY`); `Order.platformCommission = (itemsSubTotal - voucherDiscount) * Shop.commissionRate / 100`.
  - `Booking.finalAmount = courtPrice - voucherDiscount`; `Booking.platformCommission = courtPrice * Venue.commissionRate / 100` (chốt lúc tạo booking).

## 2. Đặt sân (`booking-o2o`) & Tìm bán kính toàn Việt Nam
- **Tìm bán kính:** Lọc sơ bộ bằng Bounding Box trên index `Venue(latitude, longitude)` (và `Shop(latitude, longitude)`), sau đó tính khoảng cách Haversine qua `$queryRaw`. Hỗ trợ lọc theo `province`, `district`, `sportType`, `radiusMeters` và tọa độ tâm bản đồ (`lat`, `lng`).
- **Tạo `Booking` (`PENDING_HOLD`, `holdExpiresAt = now + 10 phút`):**
  - Service vẫn truyền `Booking.district` và `Booking.sportType` (trigger DB tự ghi đè giá trị chuẩn từ `Court` -> `Venue`).
  - Trigger `check_booking_overlap` khóa dòng `Court` (`FOR NO KEY UPDATE`) và chặn trùng/chồng giờ ở mức cô lập mặc định `READ COMMITTED` - cấm đổi sang `SERIALIZABLE` hay `REPEATABLE READ`.
  - `errorFilter` tự bắt mã Postgres `23P01` (`BOOKING_OVERLAP`) -> `409` và `23514` (`CHECK`) -> `400`.
- **Check-in QR (`BookingStatus.CHECKED_IN`):** Ký và xác thực token bằng `generateQrCheckinToken` / `verifyQrCheckinToken` (`server/src/common/helpers/qr.helper.ts`, HMAC-SHA256) và kiểm tra `venue.ownerId === currentUser.id`.

## 3. Ghép kèo 2 đội & Thanh toán (`match-payment`)
- `TeamMatch` quản lý `HOST_TEAM` / `GUEST_TEAM` (`splitRatioHost + splitRatioGuest = 100`), `inviteCode`, `matchDeadline`; tạo `SplitPaymentShare` kèm `expiresAt`.
- Hỗ trợ thanh toán kết hợp `User.walletBalance` (`INTERNAL_WALLET`) và `VIETQR` (sinh URL qua `buildVietQrUrl`, nhận trực tiếp `bigint`).
- **Thanh toán gộp sân & đồ thuê:** Cho phép 1 `PaymentTransaction` gắn đồng thời `bookingId` và `orderId` (`amount` = tổng hai khoản); khi webhook về thì cập nhật `PAID` cho cả `Booking` và `Order`, đồng thời emit sự kiện Socket.IO tới room `user:<id>` và `venue:<id>`.
- **Idempotency Webhook:** Route `/api/v1/match-payment/payments/webhook` gắn `express.raw` + `vietQrWebhookGuard` trước `express.json()`. Kiểm tra `@@unique([provider, providerTransId])` trên `PaymentTransaction`; trùng mã thì bỏ qua và trả `200`.

## 4. Sàn TMĐT, Shop sân & Cho thuê (`marketplace`)
- **Quan hệ `PARTNER` - `Shop` - `Venue` - `VenueProduct`:**
  - Mỗi `PARTNER` có tối đa 1 `Shop` (`Shop.ownerId @unique`), không gắn `Shop` trực tiếp vào `Venue`.
  - Khi tạo `Venue` có bật quầy dịch vụ mà `PARTNER` chưa có `Shop`, tự tạo `Shop` gắn `ownerId` và copy địa chỉ/tọa độ từ `Venue` một lần.
  - Module `venue-product/` (`assignProductToVenue`) bắt buộc kiểm tra `venue.ownerId === product.shop.ownerId`.
- **Ràng buộc loại sản phẩm, thuê & tồn kho:**
  - `SALE_ONLY` cấm có `rentalStockQty > 0`; `RENTAL_ONLY` luôn có `isSellOnline = false` và cấm có `venueStockQty > 0` hay `onlineStockQty > 0`.
  - Đồ thuê (`RENTAL`) bắt buộc có `bookingId` của chính user đặt ở trạng thái `CONFIRMED` hoặc `CHECKED_IN`, `rentalSlots` không vượt thời lượng booking và `Order.venueId` trùng `venueId` của booking.
  - Phạm vi cắt giảm: không làm tiền cọc/hoàn cọc, không làm vòng đời trả đồ thuê, không khóa tồn kho thuê theo khung giờ, không dùng `ProductVariant` (quy cách ghi vào `Product.specs`).
  - Trừ kho atomic bằng 1 câu `UPDATE ... WHERE stock >= :qty` có điều kiện (`DELIVERY` -> `Product.onlineStockQty`; `PICKUP_AT_VENUE` bán -> `VenueProduct.venueStockQty`; thuê tại sân -> `VenueProduct.rentalStockQty`) và kiểm tra số dòng bị ảnh hưởng (`=== 1`).
  - Mỗi lần checkout chỉ tạo `Order` cho 1 `Shop`. Chỉ hủy `Order` khi `paymentStatus !== 'PAID'` (đã `PAID` thì chỉ đổi `status = CANCELLED` để thống kê, không gọi API hoàn tiền ngân hàng); khi hủy phải cộng lại kho và nhả voucher.

## 5. Khuyến mãi, Đánh giá, Chat, SEO & Cron Jobs (`engage-promo`, `ai`, `identity`, `seo-analytics`, `queues`)
- **Voucher & Referral:** Kiểm tra `appliesTo`, `ownerUserId`, `applicableStartTime..applicableEndTime`, đếm `userUsageLimit` qua `VoucherRedemption` (`releasedAt IS NULL`), cập nhật `usedCount` bằng optimistic lock (`version`). Khi hủy/hết hạn đơn, đặt `releasedAt` và giảm `usedCount`. Voucher thưởng giới thiệu tạo với `ownerUserId` là người giới thiệu và gắn vào `ReferralRecord.rewardVoucherId`.
- **Review & Rating:** Mỗi `Review` chỉ gắn 1 đối tượng (`venueId` + `bookingId` HOẶC `productId` + `orderItemId`). Tính lại `averageRating` và `reviewCount` trên `Venue` hoặc `Product` khi tạo, ẩn hoặc hiện (`isHidden`) review (`Shop` không lưu rating).
- **Chat Realtime & AI:** `Chat` phân 3 loại (`VENUE_SUPPORT` cần `venueId`, `SHOP_SUPPORT` cần `shopId`, `AI_ASSISTANT` không cần); tin nhắn bot lưu `SenderType.AI_BOT`. Tin nhắn mới emit realtime qua `getIO()` (`server/src/common/websocket.ts`) vào room `user:<id>`, `venue:<id>` hoặc `shop:<id>`.
- **Bảo mật & Tracking:** Hash mật khẩu bằng `bcryptjs`; xác thực JWT qua cookie `HttpOnly` kèm `tokenVersion`, khóa tạm theo `lockedUntil`, chặn `UserStatus.BANNED`; dùng `select` loại bỏ `passwordHash`. Mọi vi phạm ABAC/IDOR hoặc thao tác quản trị nhạy cảm trả `403` và ghi `SecurityAuditLog` qua `recordSecurityAuditLog`/`auditAction` (14 `SecurityActionType`). Validate `province` theo `VIETNAM_PROVINCES` và chuẩn hóa `district` bằng `normalizeLocationName` (`server/src/common/constants/locations.ts`); sanitize `SeoArticle.content` bằng `sanitize-html` trước khi lưu; gắn `sessionId` và UTM vào `Booking`, `Order`, `TrafficEventLog`.
- **5 Cron Job nền idempotent (`server/src/queues/`, chạy qua `node-cron`):** `booking-hold-expiry` (hủy `PENDING_HOLD` quá `holdExpiresAt` + nhả voucher), `match-auto-cancel` (chuyển `TeamMatch` quá `matchDeadline` sang `EXPIRED` + hoàn `walletBalance`), `split-share-expiry` (chuyển `SplitPaymentShare` quá `expiresAt` sang `FAILED` + nhả voucher), `cart-abandoned` (gửi email nhắc + ghi `abandonedReminderSentAt`), `fraud-click-detector` (gắn cờ `isSuspiciousClick` trên `TrafficEventLog`).