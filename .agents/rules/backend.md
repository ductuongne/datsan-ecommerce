# Backend Rules — DatSanVN

## 0. Nguyên tắc nền
- `Booking` (đặt sân) và `ShopOrder` (mua hàng) là hai luồng tách biệt: không gộp bảng, API hay logic.
- Không tin dữ liệu từ client: luôn lấy, kiểm tra hoặc tính lại ở server từ DB.
- Luồng phụ thuộc một chiều: `route → service → repository → prisma`. Không nhảy tầng, không gọi ngược.
- Chỉ `src/repositories/` và `src/lib/prisma.ts` được import `prisma`. Không `new PrismaClient()` ở nơi khác.
- Mọi file trong `src/services/` và `src/repositories/` bắt đầu bằng `import "server-only"`.
- Trước khi viết schema hoặc cấu hình Prisma, kiểm tra phiên bản `prisma` trong `package.json` và làm theo tài liệu đúng phiên bản đó.
- Secret (JWT, HMAC, SePay key) chỉ đọc từ biến môi trường.

## 1. Phân tầng
- `src/app/api/**/route.ts`: chỉ (1) Auth/RBAC/CSRF/RateLimit, (2) validate input bằng `zod`, (3) gọi service, (4) trả JSON chuẩn.
- `src/services/<domain>.service.ts`: quy tắc nghiệp vụ, state machine, tính tiền, và **điều phối transaction**. Không gọi `prisma.*`/`tx.*` và Không import `@/lib/prisma`. Được import enum và type từ `@prisma/client`.
- `src/repositories/<domain>.repo.ts`: nơi duy nhất chứa Prisma query. Mỗi hàm làm đúng một việc truy vấn, không chứa quy tắc nghiệp vụ và không validate input.
- `src/lib/`: tiện ích thuần (`prisma.ts`, `auth.ts`, `geo.ts`, `qr.ts`, `security.ts`, `format.ts`, `validations/`).
- `prisma/schema.prisma` là nguồn sự thật của DB. Không sửa tay `prisma/migrations/`.

### Quy tắc cho repository
- Tham số cuối của mọi hàm là `db: Db = prisma`. Trong transaction, service truyền `tx` vào; Không repository tự mở `$transaction`.
- Chỉ `src/repositories/tx.ts` được gọi `prisma.$transaction`, thông qua `runInTransaction`. Service mở transaction bằng `runInTransaction`.
- Luôn `select` tường minh, dùng lại khối chung trong `selects.ts` (ví dụ `User` không có `passwordHash`).
- Repository dịch lỗi Prisma thành lỗi nghiệp vụ (ví dụ `P2002` → `SlotConflictError`). Service không biết mã lỗi Prisma.
- Thao tác atomic trả kết quả rõ nghĩa (`tryDecrementStock(...)` trả `boolean`), service quyết định rollback hay không.
- Không gọi API ngoài (HTTP, gửi mail) bên trong transaction.
- Không tạo folder riêng cho transaction. Khi một file vượt khoảng 300 dòng, đổi thành thư mục `<domain>/` có `index.ts` re-export.

## 2. Chuẩn API Response & Bảo vệ dữ liệu
- Format JSON thống nhất trên toàn hệ thống:
  - Thành công: `{ data: ..., meta?: ... }`
  - Lỗi: `{ error: { code: "CONFLICT_SLOT", message: "...", details?: ... } }`
- Dùng đúng mã HTTP: `200`, `201`, `400` (sai input; lỗi theo từng field nằm trong `error.details`), `401` (chưa đăng nhập), `403` (sai role / IDOR), `404`, `409` (trùng slot / hết tồn kho / hết voucher), `429` (rate limit), `500`.
- Luôn dùng `select` tường minh khi truy vấn `User` để **không bao giờ** lộ `passwordHash`. Không trả stack trace hoặc raw error của Prisma ra response.
- Khi tạo / sửa một endpoint trong `src/app/api/`, bắt buộc cập nhật `openapi.yaml` (path, method, request body, các response `data`/`error` và mã HTTP) trong cùng commit.

## 3. Auth, RBAC, CSRF & Audit Log
- Hash mật khẩu bằng `bcrypt`; ký/xác thực JWT bằng `jose` (`HttpOnly`, `Secure` ở prod, `SameSite=Lax`).
- JWT chỉ được đặt vào cookie từ server. Không trả token trong body response và Không dùng `localStorage`/`sessionStorage`.
- Kiểm tra quyền 2 lớp: `src/proxy.ts` chặn theo prefix route, và từng Route Handler xác thực lại session + quyền sở hữu (`booking.userId`, `shopOrder.userId`, `cart.userId`, `venue.ownerId`). Vi phạm IDOR → trả `403` + ghi `SecurityAuditLog`.
- Kiểm tra `Origin`/`Referer` chống CSRF cho mọi `POST`/`PUT`/`PATCH`/`DELETE` (trừ `/api/webhooks/sepay`).
- Rate limit bắt buộc cho `/api/auth/login`, `/api/auth/register`, `/api/bookings`.
- Sanitize `BlogPost` bằng `sanitize-html` trước khi lưu DB; khai báo Security Headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`) trong `next.config.ts`.

## 4. Luật nghiệp vụ bất biến (Domain Invariants)

### 4.1. Giỏ hàng DB (`Cart`, `CartItem`) & Đặt hàng Shop (`ShopOrder`)
- `Cart` quan hệ `1-1` với `User` (`userId @unique`); `CartItem` có `@@unique([cartId, productId])`, `quantity` là số nguyên `>= 1`.
- API `/api/shop/cart` (`POST`/`PATCH`): kiểm tra `product.isActive === true` và `quantity <= product.stock` trước khi ghi.
- API tạo đơn `/api/shop/orders` chạy toàn bộ trong `prisma.$transaction()`:
  1. Đọc danh sách `CartItem` của `currentUser.id` từ DB; giỏ rỗng → trả `400`.
  2. Kiểm tra từng `Product` còn `isActive` và trừ tồn kho atomic bằng `updateMany({ where: { id, isActive: true, stock: { gte: qty } }, data: { stock: { decrement: qty } } })`. Nếu `count !== 1` → throw để rollback toàn bộ và trả `409`.
  3. Snapshot `unitPrice = product.price` vào `ShopOrderItem`, áp voucher (nếu có), tạo `ShopOrder` (mã `SH...`, trạng thái `PENDING_PAYMENT`) và xóa sạch `CartItem` của user đó.

### 4.2. Tìm sân & Đặt sân (`Booking`, `BookingSlotLock`)
- Tìm sân (`src/lib/geo.ts`): lọc Bounding Box trên index `Venue(lat, lng)` trước, sau đó tính khoảng cách chính xác bằng Haversine.
- Validate trước khi mở transaction: `bookingDate` không ở quá khứ, `startHour` và `endHour` là số nguyên, `venue.openHour <= startHour < endHour <= venue.closeHour`, `venue.isApproved === true`, `court.isActive === true`.
- Trong `prisma.$transaction()`:
  1. Giải phóng các `BookingSlotLock` đã quá hạn (`expiresAt != null && expiresAt < now`) của sân/ngày đó và chuyển `Booking` tương ứng từ `PENDING_HOLD` → `EXPIRED`.
  2. Tạo `Booking` (mã `BK...`, `status = PENDING_HOLD`, `holdExpiresAt = now + 10 phút`) và chèn từng dòng `BookingSlotLock` cho mỗi giờ trong `[startHour, endHour)`.
  3. Bắt lỗi Prisma `P2002` trên `@@unique([courtId, bookingDate, slotHour])` → trả `409`.

### 4.3. Voucher & Referral
- Áp mã voucher phải chạy **bên trong cùng transaction** tạo `Booking`/`ShopOrder`, kiểm tra đủ 6 điều kiện: `isActive`, `validFrom <= now <= validTo`, `scope` khớp luồng (`BOOKING`/`SHOP`/`ALL`), `subtotal >= minOrderValue`, `ownerUserId == null || ownerUserId === userId`, chưa dùng bởi user này.
- Tăng lượt dùng atomic: `updateMany({ where: { id, usedCount: { lt: usageLimit } }, data: { usedCount: { increment: 1 } } })`; `count === 0` → rollback, trả `409`.
- `ReferralClick`: hash IP và User-Agent; nếu phát hiện tự giới thiệu → đặt `isFlaggedFraud = true`, không cấp voucher thưởng và ghi `SecurityAuditLog`.

### 4.4. Chuyển trạng thái hợp lệ (State Machine)
- **`Booking`:**
  - `PENDING_HOLD` → `CONFIRMED` (chỉ qua SePay Webhook; đặt `BookingSlotLock.expiresAt = null` và ký `qrSignature`).
  - `PENDING_HOLD` → `CANCELLED` hoặc `EXPIRED` (bắt buộc xóa các `BookingSlotLock` liên quan).
  - `CONFIRMED` → `CHECKED_IN` (chỉ qua QR Check-in hợp lệ). Không check-in đơn chưa `CONFIRMED` hoặc đã `CHECKED_IN`.
- **`ShopOrder`:**
  - `PENDING_PAYMENT` → `PAID` (chỉ qua SePay Webhook) → `SHIPPING` → `COMPLETED` (Admin cập nhật).
  - `PENDING_PAYMENT` → `CANCELLED` (bắt buộc hoàn lại `Product.stock` trong transaction).

### 4.5. Webhook SePay & Vé QR HMAC
- **`/api/webhooks/sepay`:**
  1. Kiểm tra `SEPAY_WEBHOOK_API_KEY`; sai khóa → ghi `SecurityAuditLog` (`CRITICAL`) và trả `401`.
  2. Kiểm tra `sepayTxId @unique`; nếu đã tồn tại → trả `200` ngay (idempotent).
  3. Bóc mã `BK...` / `SH...`. Nếu không khớp đơn hoặc `transferAmount < order.totalAmount` → vẫn lưu `PaymentTransaction` + ghi `SecurityAuditLog` (`WARN`), **không** tự đổi trạng thái đơn sang đã thanh toán.
  4. Tiền về cho đơn đã `EXPIRED`/`CANCELLED`: lưu `PaymentTransaction`, ghi `SecurityAuditLog` (`WARN`), **không** tự khôi phục đơn. Admin xử lý hoàn tiền thủ công.
  5. Có endpoint giả lập webhook chuẩn chữ ký ở môi trường `development` để demo.
- **QR Check-in (`src/lib/qr.ts`):** ký `HMAC-SHA256` từ `QR_HMAC_SECRET`, so sánh bằng `crypto.timingSafeEqual`, xác minh `booking.status === "CONFIRMED"` và `booking.court.venue.ownerId === currentUser.id`. Sai chữ ký hoặc sai chủ sân → ghi `SecurityAuditLog` (`WARN`) và trả `403`.