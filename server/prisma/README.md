# Database: Nền tảng TMĐT đặt sân thể thao & mua sắm dụng cụ


| File | Vai trò |
|---|---|
| `schema.prisma` | Schema Prisma: 35 enum, 24 bảng |
| `custom-constraints.sql` | Ràng buộc Prisma không biểu diễn được: CHECK và trigger |

## 1. Cài đặt

**Yêu cầu:** PostgreSQL 14+, Prisma 7.

**Migrate (làm đúng thứ tự để không mất constraint):**

1. `npx prisma migrate dev --create-only --name init`
2. Mở file `migration.sql` vừa sinh, dán toàn bộ `custom-constraints.sql` vào **cuối** file.
3. `npx prisma migrate dev`

Giữ mọi thứ trong cùng một migration, để `custom-constraints.sql` được áp dụng đồng thời với các bảng.

## 2. Các phân hệ

| Phân hệ | Bảng |
|---|---|
| Người dùng, bảo mật, chat | `User`, `SecurityAuditLog`, `Chat`, `Message` |
| Đặt sân | `Venue`, `Court`, `Booking` |
| Ghép đội & thanh toán VietQR | `TeamMatch`, `SplitPaymentShare`, `PaymentTransaction` |
| Sàn TMĐT & cho thuê | `Shop`, `Category`, `Product`, `ProductVariant`, `Cart`, `Order`, `OrderItem` |
| Đánh giá, khuyến mãi, giới thiệu | `Review`, `Voucher`, `VoucherRedemption`, `ReferralLink`, `ReferralRecord` |
| SEO & phân tích phễu | `SeoArticle`, `TrafficEventLog` |

## 3. Mô hình Shop và Venue

Chỉ có một bảng `Shop`, phân biệt bằng `shopType`:

| | `VENUE_SHOP` | `STANDALONE_SHOP` |
|---|---|---|
| Chủ | Chủ sân (PARTNER) | Người bán dụng cụ (PARTNER) |
| `venueId` | Bắt buộc, trùng owner với Venue | `null` |
| Bán gì | Nước, đồ ăn nhẹ, thuê đồ, có thể bán vợt/bóng | Vợt, giày, quần áo, phụ kiện |
| Nhận hàng | `PICKUP_AT_VENUE`, thêm `DELIVERY` nếu `allowDelivery = true` | `DELIVERY` |
| Toạ độ | Copy từ Venue lúc tạo | Riêng |
| Rating | Dùng rating của Venue | Tổng hợp từ review sản phẩm |

### Hiển thị sản phẩm: `Product.listingScope`

| Giá trị | Trang sân | Sàn `/shop` | Dùng cho |
|---|---|---|---|
| `VENUE_ONLY` | Có | Không | Nước, đồ thuê |
| `MARKETPLACE` | Không | Có | Hàng của shop độc lập (mặc định) |
| `BOTH` | Có | Có | Hàng bán của shop sân muốn lên sàn |

- Đồ **thuê** (`RENTAL_ONLY`) luôn là `VENUE_ONLY`, DB có CHECK chặn. Lý do: không có lịch đặt sân thì không biết thuê khung giờ nào.
- Mặc định là `MARKETPLACE` để sản phẩm shop độc lập không bị ẩn khi quên set. Service đặt `VENUE_ONLY` cho nước và đồ thuê của shop sân.
- Lọc trang sân: `listingScope IN (VENUE_ONLY, BOTH)` và `shop.venueId = venue.id`.
- Lọc sàn: `listingScope IN (MARKETPLACE, BOTH)`, `product.status = ACTIVE`, `shop.status = ACTIVE`.

### Order theo từng tình huống

| Tình huống | `channel` | `bookingId` | `fulfillmentType` |
|---|---|---|---|
| Thuê đồ tại sân | `VENUE_PAGE` | **Bắt buộc** | `PICKUP_AT_VENUE` |
| Mua nước tại sân | `VENUE_PAGE` | Tuỳ chọn | `PICKUP_AT_VENUE` |
| Mua đồ bán của shop sân qua sàn | `MARKETPLACE` | `null` | `PICKUP_AT_VENUE` hoặc `DELIVERY` |
| Mua dụng cụ của shop độc lập | `MARKETPLACE` | `null` | `DELIVERY` |

### Kho

| Loại | Cột | Khi đặt | Khi trả |
|---|---|---|---|
| Hàng bán | `saleStockQty` | Trừ | Không áp dụng |
| Đồ thuê | `availableRentalQty` (≤ `totalRentalQty`) | Trừ | Cộng lại |

Cả hai trừ kho bằng optimistic locking: `UPDATE ... SET ..., version = version + 1 WHERE id = ? AND version = ?`. Nếu 0 dòng được cập nhật thì có người khác đặt trước, cần đọc lại và thử lại.

### Vòng đời đồ thuê (`OrderItem.rentalReturnStatus`)

`RESERVED` (đã đặt) → `IN_USE` (đã giao) → `RETURNED`, `DAMAGED` hoặc `LOST`.
Dòng bán luôn là `NOT_APPLICABLE`. Cọc được hoàn khi `RETURNED`, bị trừ một phần hoặc toàn bộ khi `DAMAGED` hoặc `LOST`.

## 4. Quy ước tiền tệ và công thức

Mọi cột tiền dùng `BigInt` (đơn vị VND, không có số lẻ), gồm cả `Voucher.discountValue` (với `PERCENTAGE` là số nguyên 1–100). Ngoại lệ: `commissionRate` là `Decimal(5,2)` vì là tỷ lệ phần trăm.

| Đại lượng | Công thức |
|---|---|
| Tiền thuê một dòng | `unitPrice × quantity × rentalSlots` |
| Tiền bán một dòng | `unitPrice × quantity` |
| Cọc một dòng | `depositAmount × quantity` |
| `Order.itemsSubTotal` | Tổng tiền bán và tiền thuê, **không gồm cọc** |
| `Order.finalTotal` | `itemsSubTotal + shippingFee + depositTotal − voucherDiscount` |
| `Order.platformCommission` | `(itemsSubTotal − voucherDiscount) × Shop.commissionRate / 100` |
| `Booking.finalAmount` | `courtPrice − voucherDiscount` |
| `Booking.platformCommission` | `courtPrice × Venue.commissionRate / 100`, chốt lúc tạo booking |

Hai công thức tổng đều có CHECK ở DB. Doanh thu phụ trợ của sân tính bằng `finalTotal − depositTotal`, vì cọc là tiền giữ hộ chứ không phải doanh thu.

## 5. Ràng buộc ở DB (`custom-constraints.sql`)

| Mục | Ràng buộc | Mục đích |
|---|---|---|
| Booking | Trigger `check_booking_overlap`: khoá dòng Court rồi kiểm tra chồng giờ, bỏ qua `CANCELLED` | Chặn đặt trùng và chồng giờ (18:00–19:30 với 19:00–20:00), kể cả khi hai người đặt cùng lúc |
| Booking | `endTime > startTime`; `finalAmount = courtPrice − voucherDiscount` | Toàn vẹn dữ liệu |
| Booking | Trigger đồng bộ `district`, `sportType` từ Court → Venue | Phi chuẩn hoá có chủ đích để heatmap không cần join |
| Shop | `VENUE_SHOP` có `venueId`, `STANDALONE_SHOP` không có | Đúng loại shop |
| Shop | Trigger: owner của shop sân trùng owner của Venue | Chống gắn shop vào sân của người khác |
| Product | `RENTAL_ONLY` thì `listingScope = VENUE_ONLY` | Đồ thuê không lên sàn |
| ProductVariant | `saleStockQty ≥ 0`; `availableRentalQty` trong khoảng `0..totalRentalQty` | Chống âm kho |
| Order | `finalTotal` đúng công thức; nhận tại sân thì `shippingFee = 0` | Toàn vẹn thanh toán |
| OrderItem | `quantity > 0`, `rentalSlots ≥ 1`; `SALE` là `NOT_APPLICABLE`, `RENTAL` thì không | Đúng loại dòng |
| Review | Đúng một trong `venueId` hoặc `productId`; `rating` từ 1 đến 5 | Review có một đối tượng |
| Review | `bookingId` chỉ đi với `venueId`, `orderItemId` chỉ đi với `productId` | Chỉ người đã đặt hoặc mua mới đánh giá |
| Voucher | `PERCENTAGE` trong khoảng 1–100; `usedCount ≤ totalUsageLimit`; `endDate > startDate` | Dữ liệu hợp lệ |
| VoucherRedemption | Đúng một trong `bookingId`, `orderId`, `splitShareId` | Mỗi lượt dùng gắn một đối tượng |
| TeamMatch | `splitRatioHost + splitRatioGuest = 100` | Chia tiền đủ 100% |
| Chat | `VENUE_SUPPORT` cần `venueId`, `SHOP_SUPPORT` cần `shopId`, `AI_ASSISTANT` không cần | Đúng đối tượng chat |

## 6. Việc service phải làm (DB không ép được)

- **Đồ thuê bắt buộc có `bookingId`**: kiểm tra lúc tạo Order. Booking phải thuộc về user, ở trạng thái `CONFIRMED` hoặc `CHECKED_IN`, và `rentalSlots` không vượt độ dài khung giờ đã đặt.
- **Mỗi lần checkout chỉ một shop**: `Cart.items` gom nhiều shop, nhưng `PaymentTransaction` chỉ trỏ tới một `orderId`. UI nhóm giỏ theo shop, mỗi nhóm có nút thanh toán riêng.
- **Voucher**: kiểm tra `appliesTo` (BOOKING / ORDER / BOTH), `ownerUserId` (nếu có thì chỉ owner được dùng), khung giờ `applicableStartTime`..`applicableEndTime`, `userUsageLimit` đếm qua `VoucherRedemption` có `releasedAt IS NULL`, và tăng `usedCount` bằng optimistic lock theo `version`. Khi huỷ booking hoặc đơn, đặt `releasedAt` và giảm `usedCount`.
- **Voucher thưởng giới thiệu**: tạo với `ownerUserId` là người giới thiệu, rồi gán vào `ReferralRecord.rewardVoucherId`.
- **Bắt lỗi đặt trùng giờ**: khi trigger từ chối, Prisma ném lỗi có `message` chứa `BOOKING_OVERLAP`. Service bắt lỗi này và báo "Khung giờ vừa có người đặt, vui lòng chọn giờ khác". Nên kiểm tra trước để hiện lịch trống cho khách, trigger là lớp chặn cuối. Trigger an toàn với mức cô lập mặc định `READ COMMITTED` của Prisma, không đổi sang `SERIALIZABLE` hay `REPEATABLE READ` cho thao tác đặt sân.
- **Nhả sân**: job định kỳ chuyển `PENDING_HOLD` có `holdExpiresAt < now()` sang `CANCELLED`. Index `[status, holdExpiresAt]` phục vụ job này.
- **Idempotency webhook**: dựa vào unique `[provider, providerTransId]` của `PaymentTransaction`; gặp trùng thì bỏ qua, không xử lý lại.
- **Cột `district` là chuỗi tự do**: dùng một danh sách quận cố định trong code (hằng số hoặc JSON) cho dropdown, validate ở service và dùng khi seed. Nếu để gõ lệch ("Q.7" và "Quận 7") thì Dashboard sẽ tách thành hai khu vực.
- **`Booking.district` và `Booking.sportType`** vẫn là cột bắt buộc trong Prisma, nên service phải truyền giá trị. Trigger sẽ ghi đè bằng giá trị đúng.
- **Rating**: cập nhật `Venue.averageRating`, `reviewCount`, `Product.averageRating`, `reviewCount` khi review được tạo, ẩn hoặc hiện (`isHidden`).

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

Lọc sản phẩm "gần tôi" trên sàn làm tương tự với bảng `Shop`. Với quy mô đồ án (vài trăm sân) cách này đủ nhanh.

## 8. Tracking và attribution

`Booking` và `Order` lưu `sessionId`, `utmSource`, `utmMedium`, `utmCampaign` thành cột riêng thay vì JSON, để `GROUP BY` nhanh và có index. Cách nối dữ liệu:

- Frontend sinh `sessionId`, gắn vào mọi sự kiện gửi lên `TrafficEventLog` và vào Booking, Order khi tạo.
- Phễu: `PAGE_VIEW` → `VIEW_VENUE` / `VIEW_PRODUCT` → `ADD_TO_CART` → `BEGIN_CHECKOUT` → `BOOKING_CREATED` / `PURCHASE`, dựng theo `sessionId`.
- `isSuspiciousClick` do job hoặc rule gắn dựa trên `ipAddress` và tần suất (index `[ipAddress, createdAt]`).

## 9. Query mẫu cho Dashboard

**Doanh thu sân so với doanh thu phụ trợ (nước và thuê đồ) theo sân và tháng:**

```sql
WITH court AS (
  SELECT c."venueId" AS venue_id,
         date_trunc('month', b."bookingDate")::date AS month,
         SUM(b."finalAmount") AS revenue
  FROM "Booking" b JOIN "Court" c ON c."id" = b."courtId"
  WHERE b."paymentStatus" = 'PAID' AND b."status" <> 'CANCELLED'
  GROUP BY 1, 2
), aux AS (
  SELECT s."venueId" AS venue_id,
         date_trunc('month', o."createdAt")::date AS month,
         SUM(o."finalTotal" - o."depositTotal") AS revenue
  FROM "Order" o JOIN "Shop" s ON s."id" = o."shopId"
  WHERE s."shopType" = 'VENUE_SHOP'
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
       custom-constraintsCT(ISODOW FROM b."bookingDate")::int AS day_of_week,
       custom-constraintsCT(HOUR FROM b."startTime")::int     AS hour,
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