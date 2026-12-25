# Backend Rules - DatSanVN (`server/`)

## 1. Kiến trúc Express 5 Modular, Phân tầng & Chuẩn API
- Entrypoint: `server/src/app.ts` + `server/src/server.ts`. Kết nối DB duy nhất qua `prisma` (`server/src/database/prisma.ts`) và Redis qua `redisClient` (`server/src/database/redis.ts`).
- Tổ chức 8 cụm module tại `server/src/modules/`: `booking-o2o`, `match-payment`, `marketplace` (gồm `shop`, `category`, `product`, `venue-product`, `cart`, `order`), `engage-promo`, `ai`, `identity`, `seo-analytics`, `upload`.
- **Phân định ranh giới 3 tầng trong từng module (bắt buộc):**
  - **`Controller` (`*.controller.ts`):** Chỉ nhận `req` đã qua Guard & `validateRequest`, gọi đúng 1 hàm `Service` và trả về JSON qua `sendSuccess` / `sendPaginated`. Cấm chứa `if/else` nghiệp vụ hoặc gọi trực tiếp `Repo` / `prisma`.
  - **`Service` (`*.service.ts`):** Giữ toàn bộ logic nghiệp vụ, kiểm tra quyền sở hữu ABAC/IDOR, tính toán tiền tệ `BigInt`, điều phối transaction (`prisma.$transaction`), gọi `Repo` hoặc hàm public của `Service` khác và ném `AppError` (`BadRequestError`, `ForbiddenError`, `NotFoundError`, `ConflictError`...).
  - **`Repository` (`*.repo.ts`):** **Chỉ giao tiếp với Database** (truy vấn Prisma ORM, `$queryRaw`, hoặc thực thi SQL trên `tx: Prisma.TransactionClient` được truyền từ `Service` xuống). Cấm chứa logic nghiệp vụ, cấm tính toán giá/hoa hồng, cấm kiểm tra quyền user, cấm ném `AppError` nghiệp vụ và cấm gọi Redis/Socket/Mail.
- Luồng xử lý request: Rate Limit (`strictAuthLimiter`, `otpLimiter`, `generalApiLimiter`) -> Guards (`requireAuth`/`optionalAuth`, `roleGuard`/`requireAdmin`/`requirePartnerOrAdmin`, `requireOwnership`, `vietQrWebhookGuard`) -> `validateRequest` (Zod 4) -> `Controller` -> `Service` -> `Repo` -> `auditAction` / `errorFilter` (cấm lộ stack trace hoặc raw Prisma error).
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
- `TeamMatch` quản lý `HOST_TEAM` / `GUEST_TEAM` chia tiền theo tỷ lệ suất (`hostSlots / targetSlots`, phần dư làm tròn cộng về `HOST_TEAM`), `inviteCode`, `matchDeadline`; tạo `SplitPaymentShare` kèm `expiresAt`.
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
  - Mỗi lần checkout chỉ tạo `Order` cho 1 `Shop`. Khách chỉ được tự hủy `Order` khi `paymentStatus !== 'PAID'`; Partner/Admin hủy đơn `PAID` sẽ hoàn tiền vào `User.walletBalance` (`TransactionType.WALLET_REFUND`); khi đơn/booking chuyển `COMPLETED` sẽ giải ngân tự động về ví Partner (`partner-payout.service.ts`). Khi hủy phải cộng lại kho và nhả voucher.

## 5. Khuyến mãi, Đánh giá, Chat, SEO & Cron Jobs (`engage-promo`, `ai`, `identity`, `seo-analytics`, `queues`)
- **Voucher & Referral:** Kiểm tra `appliesTo`, `ownerUserId`, `applicableStartTime..applicableEndTime`, đếm `userUsageLimit` qua `VoucherRedemption` (`releasedAt IS NULL`), cập nhật `usedCount` bằng optimistic lock (`version`). Khi hủy/hết hạn đơn, đặt `releasedAt` và giảm `usedCount`. Voucher thưởng giới thiệu tạo với `ownerUserId` là người giới thiệu và gắn vào `ReferralRecord.rewardVoucherId`.
- **Review & Rating:** Mỗi `Review` chỉ gắn 1 đối tượng (`venueId` + `bookingId` HOẶC `productId` + `orderItemId`). Tính lại `averageRating` và `reviewCount` trên `Venue` hoặc `Product` khi tạo, ẩn hoặc hiện (`isHidden`) review (`Shop` không lưu rating).
- **Chat Realtime & AI:** `Chat` phân 3 loại (`VENUE_SUPPORT` cần `venueId`, `SHOP_SUPPORT` cần `shopId`, `AI_ASSISTANT` không cần); tin nhắn bot lưu `SenderType.AI_BOT`. Tin nhắn mới emit realtime qua `getIO()` (`server/src/common/websocket.ts`) vào room `user:<id>`, `venue:<id>` hoặc `shop:<id>`.
- **Bảo mật & Tracking:** Hash mật khẩu bằng `bcryptjs`; xác thực JWT qua cookie `HttpOnly` kèm `tokenVersion`, khóa tạm theo `lockedUntil`, chặn `UserStatus.BANNED`; dùng `select` loại bỏ `passwordHash`. Mọi vi phạm ABAC/IDOR hoặc thao tác quản trị nhạy cảm trả `403` và ghi `SecurityAuditLog` qua `recordSecurityAuditLog`/`auditAction` (14 `SecurityActionType`). Validate `province` theo `VIETNAM_PROVINCES` và chuẩn hóa `district` bằng `normalizeLocationName` (`server/src/common/constants/districts.ts`); sanitize `SeoArticle.content` bằng `sanitize-html` trước khi lưu; gắn `sessionId` và UTM vào `Booking`, `Order`, `TrafficEventLog`.
- **6 Cron Job nền idempotent (`server/src/queues/`, chạy qua `node-cron`):** `booking-hold-expiry` (hủy `PENDING_HOLD` quá `holdExpiresAt` + nhả voucher), `match-auto-cancel` (chuyển `TeamMatch` quá `matchDeadline` sang `EXPIRED` + hoàn `walletBalance`), `split-share-expiry` (chuyển `SplitPaymentShare` quá `expiresAt` sang `FAILED` + nhả voucher), `order-expiry` (hủy đơn `PENDING` quá 30 phút + hoàn kho + nhả voucher), `cart-abandoned` (gửi email nhắc + ghi `abandonedReminderSentAt`), `fraud-click-detector` (gắn cờ `isSuspiciousClick` trên `TrafficEventLog`).

## 6. Quy ước Unit Test (`*.test.ts`)
- **Công cụ & Vị trí:** Dùng **Vitest** (`npm test` trong `server/`). File unit test đặt đuôi `.test.ts` ngay cạnh file nguồn (`co-located`, ví dụ `booking.service.ts` -> `booking.service.test.ts`); E2E và Security test đặt tại `server/test/e2e/` và `server/test/security/`.
- **Phạm vi bắt buộc viết Unit Test:**
  1. **Mặc định toàn bộ `*.service.ts`** trong 8 module (`booking-o2o`, `match-payment`, `marketplace`, `engage-promo`, `ai`, `identity`, `seo-analytics`).
  2. **Các file chứa nhiều logic nghiệp vụ / bảo mật ngoài Service:**
     - `server/src/common/helpers/*.ts` (tính khoảng cách Haversine, ký/xác thực HMAC QR check-in, tạo URL VietQR, slug).
     - `server/src/middlewares/guards/*.ts` và `filters/*.ts` (kiểm tra sở hữu ABAC/IDOR, xác thực chữ ký `vietqr-webhook.guard.ts`, ánh xạ lỗi Postgres `23P01` và `23514` trong `error.filter.ts`).
     - `server/src/queues/*.ts` (6 cron job định kỳ).
  3. **Không viết Unit Test cho `*.repo.ts`:** Vì `Repo` chỉ chứa câu lệnh truy vấn DB thuần túy, tầng này sẽ được kiểm thử trực tiếp với PostgreSQL qua E2E test tại `server/test/e2e/`.
- **Nguyên tắc viết Unit Test:**
  - **Cô lập tuyệt đối đơn vị đang kiểm thử:** Không kết nối DB, Redis hay mạng thật. Khi test một hàm trong `*.service.ts`, phải mock toàn bộ `*.repo.ts` liên quan, hàm của `Service` khác, `prisma.$transaction`, `redisClient`, `getIO()`, `storageService` và `mail.service` bằng `vi.mock(...)`.
  - **Test thiết kế riêng theo từng hàm:** Mỗi hàm có đầu vào, điều kiện biên và nhánh xử lý khác nhau — không dùng một bộ test rập khuôn. Cần viết đủ các case phủ hết nhánh rẽ của hàm đó: luồng thành công (đúng dữ liệu trả về và tham số gọi xuống Repo/Service con), các nhánh điều kiện biên/dữ liệu không hợp lệ, và các nhánh lỗi/phân quyền (ném đúng lớp `AppError` tương ứng).