# Backend Rules — DatSanVN (`server/`)

## 1. Kiến trúc Modular & Chuẩn API
- Tổ chức 8 module tại `server/src/modules/`: `booking-o2o`, `match-payment`, `marketplace`, `engage-promo`, `ai`, `identity`, `seo-analytics`, `upload`.
- Luồng xử lý request: `Guards` (`ThrottlerGuard`, `JwtAuthGuard`, `RolesGuard`, `VietQrWebhookGuard`) → `ValidationPipe` → `Controller` (chỉ nhận input, gọi đúng 1 hàm Service, trả response) → `Service` (nghiệp vụ, kiểm tra ABAC/IDOR, transaction) → `Interceptors & Filters` (`LoggingInterceptor`, `AuditLogInterceptor`, Global Exception Filter chuẩn hóa lỗi, cấm lộ stack trace hoặc raw Prisma error).
- Format JSON thống nhất: `{ data: ..., meta?: ... }` khi thành công; `{ error: { code: "...", message: "..." } }` khi lỗi.
- **Công thức tiền tệ `BigInt` (khớp `CHECK` DB):**
  - Dòng `RENTAL`: `unitPrice * quantity * rentalSlots`; dòng `SALE`: `unitPrice * quantity` (`rentalSlots = 1`).
  - `Order.finalTotal = itemsSubTotal + shippingFee - voucherDiscount` (`shippingFee = 0` nếu `PICKUP_AT_VENUE`, đồng giá nếu `DELIVERY`); `Order.platformCommission = (itemsSubTotal - voucherDiscount) * Shop.commissionRate / 100`.
  - `Booking.finalAmount = courtPrice - voucherDiscount`; `Booking.platformCommission = courtPrice * Venue.commissionRate / 100` (chốt lúc tạo booking).

## 2. Đặt sân (`booking-o2o`) & Tìm bán kính
- **Tìm bán kính:** Lọc sơ bộ bằng Bounding Box trên index `Venue(latitude, longitude)` (và `Shop(latitude, longitude)`), sau đó tính khoảng cách Haversine qua `$queryRaw`.
- **Tạo `Booking` (`PENDING_HOLD`, `holdExpiresAt = now + 10 phút`):**
  - Service vẫn truyền `Booking.district` và `Booking.sportType` (trigger DB tự ghi đè giá trị chuẩn từ `Court` → `Venue`).
  - Trigger `check_booking_overlap` khóa dòng `Court` và chặn trùng/chồng giờ ở mức cô lập mặc định `READ COMMITTED` — cấm đổi sang `SERIALIZABLE` hay `REPEATABLE READ`.
  - Bắt lỗi trigger `BOOKING_OVERLAP` (mã Postgres `23P01`) trả `409`; bắt lỗi `CHECK` (`23514`) trả `400` hoặc `409`, không để thành `500`.
- **Check-in QR (`BookingStatus.CHECKED_IN`):** Xác thực chữ ký HMAC-SHA256 và kiểm tra `venue.ownerId === currentUser.id`.

## 3. Ghép kèo 2 đội & Thanh toán (`match-payment`)
- `TeamMatch` quản lý `HOST_TEAM` / `GUEST_TEAM` (`splitRatioHost + splitRatioGuest = 100`), `inviteCode`, `matchDeadline`; tạo `SplitPaymentShare` kèm `expiresAt`.
- Hỗ trợ thanh toán kết hợp `User.walletBalance` (`INTERNAL_WALLET`) và `VIETQR`.
- **Thanh toán gộp sân & đồ thuê:** Cho phép 1 `PaymentTransaction` gắn đồng thời `bookingId` và `orderId` (`amount` = tổng hai khoản); khi webhook về thì cập nhật `PAID` cho cả `Booking` và `Order`.
- **Idempotency Webhook:** Kiểm tra `@@unique([provider, providerTransId])` trên `PaymentTransaction`; trùng mã thì bỏ qua và trả `200`.

## 4. Sàn TMĐT, Shop sân & Cho thuê (`marketplace`)
- **Quan hệ `PARTNER` – `Shop` – `Venue` – `VenueProduct`:**
  - Mỗi `PARTNER` có tối đa 1 `Shop` (`Shop.ownerId @unique`), không gắn `Shop` trực tiếp vào `Venue`.
  - Khi tạo `Venue` có bật quầy dịch vụ mà `PARTNER` chưa có `Shop`, tự tạo `Shop` gắn `ownerId` và copy địa chỉ/tọa độ từ `Venue` một lần.
  - `assignProductToVenue` bắt buộc kiểm tra `venue.ownerId === product.shop.ownerId`.
- **Ràng buộc loại sản phẩm, thuê & tồn kho:**
  - `SALE_ONLY` cấm có `rentalStockQty > 0`; `RENTAL_ONLY` luôn có `isSellOnline = false` và cấm có `venueStockQty > 0` hay `onlineStockQty > 0`.
  - Đồ thuê (`RENTAL`) bắt buộc có `bookingId` của chính user đặt ở trạng thái `CONFIRMED` hoặc `CHECKED_IN`, `rentalSlots` không vượt thời lượng booking và `Order.venueId` trùng `venueId` của booking.
  - Phạm vi cắt giảm: không làm tiền cọc/hoàn cọc, không làm vòng đời trả đồ thuê, không khóa tồn kho thuê theo khung giờ, không dùng `ProductVariant` (quy cách ghi vào `Product.specs`).
  - Trừ kho atomic bằng 1 câu `UPDATE ... WHERE stock >= :qty` có điều kiện (`DELIVERY` → `Product.onlineStockQty`; `PICKUP_AT_VENUE` bán → `VenueProduct.venueStockQty`; thuê tại sân → `VenueProduct.rentalStockQty`) và kiểm tra số dòng bị ảnh hưởng (`=== 1`).
  - Mỗi lần checkout chỉ tạo `Order` cho 1 `Shop`. Chỉ hủy `Order` khi `paymentStatus !== 'PAID'` (đã `PAID` thì chỉ đổi `status = CANCELLED` để thống kê, không gọi API hoàn tiền ngân hàng); khi hủy phải cộng lại kho và nhả voucher.

## 5. Khuyến mãi, Đánh giá, Chat, SEO & Queues (`engage-promo`, `ai`, `identity`, `seo-analytics`, `queues`)
- **Voucher & Referral:** Kiểm tra `appliesTo`, `ownerUserId`, `applicableStartTime..applicableEndTime`, đếm `userUsageLimit` qua `VoucherRedemption` (`releasedAt IS NULL`), cập nhật `usedCount` bằng optimistic lock (`version`). Khi hủy/hết hạn đơn, đặt `releasedAt` và giảm `usedCount`. Voucher thưởng giới thiệu tạo với `ownerUserId` là người giới thiệu và gắn vào `ReferralRecord.rewardVoucherId`.
- **Review & Rating:** Mỗi `Review` chỉ gắn 1 đối tượng (`venueId` + `bookingId` HOẶC `productId` + `orderItemId`). Tính lại `averageRating` và `reviewCount` trên `Venue` hoặc `Product` khi tạo, ẩn hoặc hiện (`isHidden`) review (`Shop` không lưu rating).
- **Chat & AI:** `Chat` phân 3 loại (`VENUE_SUPPORT` cần `venueId`, `SHOP_SUPPORT` cần `shopId`, `AI_ASSISTANT` không cần); tin nhắn bot lưu `SenderType.AI_BOT`.
- **Bảo mật & Tracking:** Hash mật khẩu bằng `bcryptjs`; xác thực JWT kèm `tokenVersion`, khóa tạm theo `lockedUntil`, chặn `UserStatus.BANNED`; dùng `select` loại bỏ `passwordHash`. Mọi vi phạm ABAC/IDOR hoặc thao tác quản trị nhạy cảm trả `403` và ghi `SecurityAuditLog` (14 `SecurityActionType`). Validate `district` theo hằng số cố định; sanitize `SeoArticle.content` trước khi lưu; gắn `sessionId` và UTM vào `Booking`, `Order`, `TrafficEventLog`.
- **5 Queue nền idempotent (`server/src/queues/`):** `booking-hold-expiry` (hủy `PENDING_HOLD` quá `holdExpiresAt` + nhả voucher), `match-auto-cancel` (chuyển `TeamMatch` quá `matchDeadline` sang `EXPIRED` + hoàn `walletBalance`), `split-share-expiry` (chuyển `SplitPaymentShare` quá `expiresAt` sang `FAILED` + nhả voucher), `cart-abandoned` (gửi email nhắc + ghi `abandonedReminderSentAt`), `fraud-click-detector` (gắn cờ `isSuspiciousClick` trên `TrafficEventLog`).