# Database Seeds — DatSanVN (`server/src/database/seeds`)

Bộ seed dữ liệu mẫu đầy đủ cho toàn bộ **24 bảng Prisma**, tuân thủ các trigger và `CHECK` constraint trong `server/prisma/custom-constraints.sql`.

## Điều kiện trước khi chạy

1. PostgreSQL đang chạy và đã cấu hình `DATABASE_URL` trong `server/.env`.
2. Đã chạy Prisma migration và áp dụng `server/prisma/custom-constraints.sql`.
3. *(Tùy chọn)* Có thể đặt `SEED_IMAGE_BASE_URL` (mặc định lấy `CLIENT_URL` hoặc `http://localhost:3000`) để trỏ ảnh mẫu về `client/public/images/`.

## Lệnh chạy

```powershell
# Chạy seed lần đầu (tự động bỏ qua nếu đã có admin@datsanvn.vn)
cd server
npm run prisma:seed

# Xóa sạch dữ liệu 24 bảng (RESTART IDENTITY CASCADE) và seed lại từ đầu
cd server
npx tsx src/database/seeds/seed.ts --reset
```

## 4. Tài khoản mẫu

Mật khẩu chung cho tất cả tài khoản: **`Password123!`**

| Vai trò | Email | Số dư ví | Ghi chú |
| --- | --- | --- | --- |
| `ADMIN` | `admin@datsanvn.vn` | `0đ` | Quản trị toàn sàn |
| `PARTNER` | `partner1@datsanvn.vn` | `15.000.000đ` | Chủ sân HCM/Đà Nẵng & `Saigon Pro Sport Gear` |
| `PARTNER` | `partner2@datsanvn.vn` | `8.500.000đ` | Chủ sân Hà Nội (1 `ACTIVE`, 1 `PENDING`) & `Hanoi Racket & Pickleball Store` |
| `USER` | `user1@datsanvn.vn` | `2.500.000đ` | Có 2 địa chỉ giao hàng, mã giới thiệu `DSV-SEED01` |
| `USER` | `user2@datsanvn.vn` | `1.200.000đ` | Đã tham gia ghép kèo & đánh giá sân |
| `USER` | `user3@datsanvn.vn` | `900.000đ` | Có giỏ hàng mẫu & đơn hàng đang giao |
| `USER` | `user4@datsanvn.vn` | `500.000đ` | Có lịch giữ chỗ `PENDING_HOLD` |

## 5. Dữ liệu test nhanh

- **Mã giảm giá:** `DATSAN50K` (giảm 50k), `CHAOHE15` (giảm 15% tối đa 50k), `GIOVANG20` (khung giờ `06:00–11:00`), `SAIGONSHOP30K` (riêng shop Saigon), `REF-SEED-U1` (riêng `user1`).
- **Mã giới thiệu:** `DSV-SEED01` (của `user1`).
- **Mã kèo:** `KEO-SEED01` (`MATCHED`, đã gắn booking chia tiền), `KEO-SEED02` & `KEO-SEED03` (`WAITING_OPPONENT`).
- **Booking mẫu:** `BK26SEED01`..`BK26SEED06` (gồm `COMPLETED`, `CHECKED_IN`, `CONFIRMED` sẵn sàng test quét QR check-in, `PENDING_HOLD`, `SPLIT_MATCH`).
- **Đơn hàng mẫu:** `DH26SEED01` (`DELIVERY` / `COMPLETED`), `DH26SEED02` (`PICKUP_AT_VENUE` kèm đồ thuê), `DH26SEED03` (`DELIVERY` / `SHIPPING`).
