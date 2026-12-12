# Database: Nền tảng TMĐT đặt sân thể thao & mua sắm dụng cụ
 
| File | Vai trò |
|---|---|
| `schema.prisma` | Schema Prisma: 32 enum, 24 bảng |
| `custom-constraints.sql` | Ràng buộc Prisma không biểu diễn được: CHECK và trigger |
 
## 1. Cài đặt
 
**Yêu cầu:** PostgreSQL 14+, Prisma 7.
 
**Migrate (làm đúng thứ tự để không mất constraint):**
 
1. `npx prisma migrate dev --create-only --name init`
2. Mở file `migration.sql` vừa sinh, dán toàn bộ `custom-constraints.sql` vào **cuối** file.
3. `npx prisma migrate dev`
 
Giữ mọi thứ trong cùng một migration, để `custom-constraints.sql` được áp dụng đồng thời với các bảng. Nếu DB dev đang có schema cũ (có `ProductVariant`, `Shop.venueId`...), chạy `npx prisma migrate reset` trước rồi làm lại 3 bước trên.
 
## 2. Các phân hệ
 
| Phân hệ | Bảng |
|---|---|
| Người dùng, bảo mật, chat | `User`, `SecurityAuditLog`, `Chat`, `Message` |
| Đặt sân | `Venue`, `Court`, `Booking` |
| Ghép đội & thanh toán VietQR | `TeamMatch`, `SplitPaymentShare`, `PaymentTransaction` |
| Sàn TMĐT & cho thuê | `Shop`, `Category`, `Product`, `VenueProduct`, `Cart`, `Order`, `OrderItem` |
| Đánh giá, khuyến mãi, giới thiệu | `Review`, `Voucher`, `VoucherRedemption`, `ReferralLink`, `ReferralRecord` |
| SEO & phân tích phễu | `SeoArticle`, `TrafficEventLog` |
 
## 3. Mô hình Shop, Product và Venue
 
Mỗi Partner có tối đa **một** `Shop` (`User 1 — 0..1 Shop`, `Shop.ownerId` là `@unique`). Shop là kho tổng: sản phẩm được tạo **một lần** ở `Product`, sau đó phân bổ xuống từng cụm sân qua bảng `VenueProduct`. Shop không gắn với Venue nào.
 
```
User (PARTNER) ── 1:0..*  ── Venue
      │                        │
      └── 1:0..1 ── Shop       │ 1:0..*
                     │         ▼
                     │ 1:0..*  VenueProduct  [UNIQUE(venueId, productId)]
                     ▼         ▲
                  Product ─────┘ 1:0..*
```
 
| Bảng | Vai trò |
|---|---|
| `Shop` | Gian hàng, đồng thời là danh mục gốc của đối tác. Giữ hoa hồng, voucher, địa chỉ shop |
| `Product` | Thông tin dùng chung: tên, ảnh, `salePrice`, `onlineStockQty` (kho bán online giao tận nhà), `isSellOnline` |
| `VenueProduct` | Sản phẩm nào có ở sân nào: `venueStockQty` (tồn bán tại quầy), `rentalStockQty` (tồn cho thuê), `venueSalePrice?` (null thì dùng `Product.salePrice`), `rentalPricePerSlot?`, `isAvailable` |
 
### Hai tình huống chính
 
| Tình huống | Cách tạo dữ liệu |
|---|---|
| Chủ sân chỉ bán nước và cho thuê vợt tại sân | Khi Partner tạo Venue và bật "có quầy dịch vụ", service tự tạo Shop nếu chủ chưa có. Sản phẩm tạo với `isSellOnline = false`, rồi gắn vào `VenueProduct` của từng sân |
| Cửa hàng bán dụng cụ, không có sân | Chỉ có `Shop` và `Product` (`isSellOnline = true`), không có dòng nào trong `VenueProduct` |
 
### Hiển thị sản phẩm
 
| Màn hình | Điều kiện lọc |
|---|---|
| Trang chi tiết sân | `VenueProduct.venueId = :id`, `isAvailable = true`, `Product.status = ACTIVE` |
| Sàn TMĐT (sản phẩm) | `Product.isSellOnline = true`, `Product.status = ACTIVE`, `Shop.status = ACTIVE` |
| Sàn TMĐT (danh sách shop) | Chỉ shop có ít nhất một sản phẩm thoả điều kiện dòng trên, nên quầy nước nội bộ không hiện lên sàn |
 
- Đồ **thuê** (`RENTAL_ONLY`) luôn có `isSellOnline = false`, DB có CHECK chặn. Lý do: không có lịch đặt sân thì không biết thuê khung giờ nào.
- Mỗi chủ sân chỉ hiện **một** shop và mỗi sản phẩm **một** thẻ trên sàn, nên lượt bán và review không bị chia nhỏ theo sân.
 
### Order theo từng tình huống
 
| Tình huống | `channel` | `fulfillmentType` | `venueId` | `bookingId` | Trừ kho ở |
|---|---|---|---|---|---|
| Thuê đồ tại sân | `VENUE_PAGE` | `PICKUP_AT_VENUE` | Bắt buộc | **Bắt buộc** | `VenueProduct.rentalStockQty` |
| Mua nước tại sân | `VENUE_PAGE` | `PICKUP_AT_VENUE` | Bắt buộc | Tuỳ chọn | `VenueProduct.venueStockQty` |
| Mua hàng của shop sân qua sàn, nhận tại sân | `MARKETPLACE` | `PICKUP_AT_VENUE` | Bắt buộc | `null` | `VenueProduct.venueStockQty` |
| Mua hàng giao tận nhà | `MARKETPLACE` | `DELIVERY` | `null` | `null` | `Product.onlineStockQty` |
 
### Kho
 
| Loại | Cột | Khi đặt | Khi huỷ đơn |
|---|---|---|---|
| Bán online (giao tận nhà) | `Product.onlineStockQty` | Trừ | Cộng lại |
| Bán tại quầy | `VenueProduct.venueStockQty` | Trừ | Cộng lại |
| Cho thuê tại sân | `VenueProduct.rentalStockQty` | Trừ | Cộng lại |
 
Trừ kho bằng một câu `UPDATE` duy nhất có điều kiện, rồi kiểm tra số dòng bị ảnh hưởng:
 
```sql
UPDATE "VenueProduct"
SET "venueStockQty" = "venueStockQty" - :qty
WHERE "venueId" = :venueId AND "productId" = :productId AND "venueStockQty" >= :qty;
```
 
Nếu 0 dòng được cập nhật thì hết hàng hoặc có người đặt trước, trả lỗi cho khách. CHECK `>= 0` ở DB là lớp bảo vệ thứ hai.
 
### Phạm vi đã cắt giảm có chủ đích
 
Để phù hợp quy mô đồ án, các phần sau **không** làm:
 
- Tiền cọc và hoàn cọc.
- Vòng đời trả đồ thuê (đang mượn, đã trả, làm hỏng) và màn hình nhân viên xác nhận thu hồi.
- Kiểm tra tồn kho thuê theo từng khung giờ. Tồn kho thuê chỉ tính theo số lượng, nên hai ca liền nhau cùng thuê một cây vợt thì hệ thống không biết cây vợt đang bận.
- Biến thể sản phẩm (`ProductVariant`). Size hay quy cách ghi vào `Product.specs` (ví dụ `"4U/G5"`, `"Size 41"`); nếu cần hai size thì tạo hai `Product`.
 
## 4. Quy ước tiền tệ và công thức
 
Mọi cột tiền dùng `BigInt` (đơn vị VND, không có số lẻ), gồm cả `Voucher.discountValue` (với `PERCENTAGE` là số nguyên 1–100). Ngoại lệ: `commissionRate` là `Decimal(5,2)` vì là tỷ lệ phần trăm.
 
| Đại lượng | Công thức |
|---|---|
| Tiền thuê một dòng | `unitPrice × quantity × rentalSlots` |
| Tiền bán một dòng | `unitPrice × quantity` |
| `Order.itemsSubTotal` | Tổng tiền bán và tiền thuê của các dòng |
| `Order.finalTotal` | `itemsSubTotal + shippingFee − voucherDiscount` |
| `Order.shippingFee` | `0` nếu `PICKUP_AT_VENUE`, một mức đồng giá nếu `DELIVERY` |
| `Order.platformCommission` | `(itemsSubTotal − voucherDiscount) × Shop.commissionRate / 100` |
| `Booking.finalAmount` | `courtPrice − voucherDiscount` |
| `Booking.platformCommission` | `courtPrice × Venue.commissionRate / 100`, chốt lúc tạo booking |
 
Hai công thức tổng đều có CHECK ở DB. Giá tại sân lấy `VenueProduct.venueSalePrice`, nếu null thì dùng `Product.salePrice`; `OrderItem.unitPrice` chốt giá tại thời điểm đặt.
 
## 5. Ràng buộc ở DB (`custom-constraints.sql`)
 
| Mục | Ràng buộc | Mục đích |
|---|---|---|
| Booking | Trigger `check_booking_overlap`: khoá dòng Court rồi kiểm tra chồng giờ, bỏ qua `CANCELLED` | Chặn đặt trùng và chồng giờ (18:00–19:30 với 19:00–20:00), kể cả khi hai người đặt cùng lúc |
| Booking | `endTime > startTime`; `finalAmount = courtPrice − voucherDiscount` | Toàn vẹn dữ liệu |
| Booking | Trigger đồng bộ `district`, `sportType` từ Court → Venue | Phi chuẩn hoá có chủ đích để heatmap không cần join |
| VenueProduct | `venueStockQty >= 0`, `rentalStockQty >= 0`; có `rentalStockQty > 0` thì phải có `rentalPricePerSlot` | Chống âm kho, đồ thuê phải có giá |
| Product | `RENTAL_ONLY` thì `isSellOnline = false`; `onlineStockQty >= 0` | Đồ thuê không lên sàn, chống âm kho |
| Order | `finalTotal` đúng công thức; nhận tại sân thì `shippingFee = 0` | Toàn vẹn thanh toán |
| Order | `PICKUP_AT_VENUE` thì `venueId` bắt buộc; `DELIVERY` thì `venueId` phải null | Dashboard doanh thu phụ trợ theo sân không bị hụt |
| OrderItem | `quantity > 0`, `rentalSlots >= 1`; dòng bán thì `rentalSlots = 1` | Đúng loại dòng |
| Review | Đúng một trong `venueId` hoặc `productId`; `rating` từ 1 đến 5 | Review có một đối tượng |
| Review | `bookingId` chỉ đi với `venueId`, `orderItemId` chỉ đi với `productId` | Chỉ người đã đặt hoặc mua mới đánh giá |
| Voucher | `PERCENTAGE` trong khoảng 1–100; `usedCount <= totalUsageLimit`; `endDate > startDate` | Dữ liệu hợp lệ |
| VoucherRedemption | Đúng một trong `bookingId`, `orderId`, `splitShareId` | Mỗi lượt dùng gắn một đối tượng |
| TeamMatch | `splitRatioHost + splitRatioGuest = 100` | Chia tiền đủ 100% |
| Chat | `VENUE_SUPPORT` cần `venueId`, `SHOP_SUPPORT` cần `shopId`, `AI_ASSISTANT` không cần | Đúng đối tượng chat |
 
## 6. Việc service phải làm (DB không ép được)
 
- **Phân bổ sản phẩm xuống sân** (`assignProductToVenue`): kiểm tra `venue.ownerId === product.shop.ownerId`, để chủ sân chỉ phân bổ hàng của chính shop mình vào sân mình sở hữu. Sau này muốn cho shop ngoài ký gửi hàng tại sân thì chỉ cần gỡ điều kiện này.
- **Tạo Shop ngầm**: khi Partner tạo Venue có bật "quầy dịch vụ" mà chưa có Shop, tạo Shop gắn `ownerId`, copy địa chỉ và toạ độ từ Venue một lần (không cần trigger đồng bộ).
- **Loại sản phẩm và cột thuê/bán**: sản phẩm `SALE_ONLY` thì không được có `rentalStockQty > 0` trong `VenueProduct`; `RENTAL_ONLY` thì không có `venueStockQty` hay `onlineStockQty`. Việc này cần join sang `Product` nên kiểm tra ở service.
- **Đồ thuê bắt buộc có `bookingId`**: kiểm tra lúc tạo Order. Booking phải thuộc về user, ở trạng thái `CONFIRMED` hoặc `CHECKED_IN`, và `rentalSlots` không vượt độ dài khung giờ đã đặt. `Order.venueId` phải trùng venue của booking đó.
- **Chọn kho để trừ** theo `fulfillmentType`: `DELIVERY` trừ `Product.onlineStockQty`, `PICKUP_AT_VENUE` trừ đúng dòng `VenueProduct` theo khoá `(venueId, productId)`.
- **Mỗi lần checkout chỉ một shop**: `Cart.items` có thể gom hàng của nhiều shop, nhưng `Order.shopId` chỉ có một giá trị. UI nhóm giỏ theo shop, mỗi nhóm tạo một Order riêng.
- **Thanh toán gộp sân và đồ thuê**: để khách trả một lần qua VietQR, tạo một `PaymentTransaction` có cả `bookingId` và `orderId`, `amount` bằng tổng hai khoản. Khi webhook về thì đánh dấu `PAID` cho cả Booking lẫn Order.
- **Cấu trúc `Cart.items`** (JSON): mỗi phần tử gồm `productId`, `venueId?` (có khi mua hoặc thuê tại sân), `type` (`SALE` hoặc `RENTAL`), `quantity`, và `rentalSlots` nếu là thuê.
- **Voucher**: kiểm tra `appliesTo` (BOOKING / ORDER / BOTH), `ownerUserId` (nếu có thì chỉ owner được dùng), khung giờ `applicableStartTime`..`applicableEndTime`, `userUsageLimit` đếm qua `VoucherRedemption` có `releasedAt IS NULL`, và tăng `usedCount` bằng optimistic lock theo `version`. Khi huỷ booking hoặc đơn, đặt `releasedAt` và giảm `usedCount`.
- **Voucher thưởng giới thiệu**: tạo với `ownerUserId` là người giới thiệu, rồi gán vào `ReferralRecord.rewardVoucherId`.
- **Bắt lỗi đặt trùng giờ**: khi trigger từ chối, lỗi trả về có `message` chứa `BOOKING_OVERLAP` (mã Postgres `23P01`). Service bắt lỗi này và báo "Khung giờ vừa có người đặt, vui lòng chọn giờ khác". Nên kiểm tra trước để hiện lịch trống cho khách, trigger là lớp chặn cuối. Trigger an toàn với mức cô lập mặc định `READ COMMITTED` của Prisma, không đổi sang `SERIALIZABLE` hay `REPEATABLE READ` cho thao tác đặt sân. Các lỗi `CHECK` (mã `23514`) nên trả về 400 hoặc 409, không để thành 500.
- **Nhả sân**: job định kỳ chuyển `PENDING_HOLD` có `holdExpiresAt < now()` sang `CANCELLED`. Index `[status, holdExpiresAt]` phục vụ job này.
- **Huỷ đơn**: chỉ huỷ được khi chưa thanh toán. Đơn đã `PAID` thì chỉ đổi trạng thái sang `CANCELLED` để thống kê, không gọi API hoàn tiền sang ngân hàng. Khi huỷ nhớ cộng lại kho và nhả voucher.
- **Idempotency webhook**: dựa vào unique `[provider, providerTransId]` của `PaymentTransaction`; gặp trùng thì bỏ qua, không xử lý lại.
- **Cột `district` là chuỗi tự do**: dùng một danh sách quận cố định trong code (hằng số hoặc JSON) cho dropdown, validate ở service và dùng khi seed. Nếu để gõ lệch ("Q.7" và "Quận 7") thì Dashboard sẽ tách thành hai khu vực.
- **`Booking.district` và `Booking.sportType`** vẫn là cột bắt buộc trong Prisma, nên service phải truyền giá trị. Trigger sẽ ghi đè bằng giá trị đúng.
- **Rating**: cập nhật `Venue.averageRating`, `reviewCount`, `Product.averageRating`, `reviewCount` khi review được tạo, ẩn hoặc hiện (`isHidden`). `Shop` không lưu rating; khi cần hiển thị thì tổng hợp từ review của các sản phẩm.
 
## 7. Tìm theo bán kính
 
Không dùng PostGIS, nên khoảng cách tính bằng công thức Haversine trong `$queryRaw`. Để tránh tính cho mọi dòng, lọc thô bằng hình chữ nhật bao quanh trước (dùng index `[latitude, longitude]`), rồi mới tính khoảng cách chính xác cho các dòng còn lại.
 
```ts
const R = radiusMeters
const dLat = R / 111320
const dLng = R / (111320 * Math.cos((lat * Math.PI) / 180))
 
const venues = await prisma.$queryRaw`
  SELECT * FROM (
    SELECT id, name,
      6371000 * 2 * ASIN(SQRT(
        POWER(SIN(RADIANS(latitude::float8 - ${lat}::float8) / 2), 2) +
        COS(RADIANS(${lat}::float8)) * COS(RADIANS(latitude::float8)) *
        POWER(SIN(RADIANS(longitude::float8 - ${lng}::float8) / 2), 2)
      )) AS meters
    FROM "Venue"
    WHERE status = 'ACTIVE'
      AND latitude  BETWEEN ${lat - dLat}::numeric AND ${lat + dLat}::numeric
      AND longitude BETWEEN ${lng - dLng}::numeric AND ${lng + dLng}::numeric
  ) t
  WHERE meters <= ${R}::float8
  ORDER BY meters`
```
 
Lọc shop "gần tôi" trên sàn làm tương tự với bảng `Shop`. Với quy mô đồ án (vài trăm sân) cách này đủ nhanh.
 
## 8. Tracking và attribution
 
`Booking` và `Order` lưu `sessionId`, `utmSource`, `utmMedium`, `utmCampaign` thành cột riêng thay vì JSON, để `GROUP BY` nhanh và có index. Cách nối dữ liệu:
 
- Frontend sinh `sessionId`, gắn vào mọi sự kiện gửi lên `TrafficEventLog` và vào Booking, Order khi tạo.
- Phễu: `PAGE_VIEW` → `VIEW_VENUE` / `VIEW_PRODUCT` → `ADD_TO_CART` → `BEGIN_CHECKOUT` → `BOOKING_CREATED` / `PURCHASE`, dựng theo `sessionId`.
- `isSuspiciousClick` do job hoặc rule gắn dựa trên `ipAddress` và tần suất (index `[ipAddress, createdAt]`).
 
## 9. Query mẫu cho Dashboard
 
**Doanh thu sân so với doanh thu phụ trợ (nước và thuê đồ) theo sân và tháng.** Doanh thu phụ trợ lấy các đơn có `venueId`, không cần join qua Shop:
 
```sql
WITH court AS (
  SELECT c."venueId" AS venue_id,
         date_trunc('month', b."bookingDate")::date AS month,
         SUM(b."finalAmount") AS revenue
  FROM "Booking" b JOIN "Court" c ON c."id" = b."courtId"
  WHERE b."paymentStatus" = 'PAID' AND b."status" <> 'CANCELLED'
  GROUP BY 1, 2
), aux AS (
  SELECT o."venueId" AS venue_id,
         date_trunc('month', o."createdAt")::date AS month,
         SUM(o."finalTotal") AS revenue
  FROM "Order" o
  WHERE o."venueId" IS NOT NULL
    AND o."paymentStatus" = 'PAID' AND o."status" <> 'CANCELLED'
  GROUP BY 1, 2
)
SELECT COALESCE(court.venue_id, aux.venue_id) AS venue_id,
       COALESCE(court.month, aux.month)       AS month,
       COALESCE(court.revenue, 0)             AS court_revenue,
       COALESCE(aux.revenue, 0)               AS aux_revenue
FROM court FULL JOIN aux
  ON court.venue_id = aux.venue_id AND court.month = aux.month;
```
 
**Heatmap khung giờ theo loại sân:**
 
```sql
SELECT b."sportType",
       EXTRACT(ISODOW FROM b."bookingDate")::int AS day_of_week,
       EXTRACT(HOUR FROM b."startTime")::int     AS hour,
       COUNT(*)                                  AS bookings
FROM "Booking" b
WHERE b."status" <> 'CANCELLED'
GROUP BY 1, 2, 3;
```
 
**Nguồn traffic tạo ra nhiều đặt sân nhất:**
 
```sql
SELECT COALESCE("utmSource", 'direct') AS source,
       COUNT(*) AS bookings,
       SUM("finalAmount") AS revenue
FROM "Booking"
WHERE "paymentStatus" = 'PAID'
GROUP BY 1
ORDER BY revenue DESC;
```
 
**Mật độ người đặt theo khu vực:** `GROUP BY "district"` trên `Booking` (index `[district, createdAt]`).
 
## 10. Ghi chú
 
- Chạy `npx prisma validate` sau mỗi lần sửa schema.
- Sửa `custom-constraints.sql` xong cần tạo migration mới cho phần thay đổi, không sửa lại migration đã áp dụng.
 