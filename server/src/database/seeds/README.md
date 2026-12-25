# Database Seeds — DatSanVN (`server/src/database/seeds`)

Bộ seed dữ liệu mẫu đầy đủ cho toàn bộ **25 bảng Prisma** (bao gồm dữ liệu thực tế đã làm sạch và lịch sử mô phỏng 6 tháng), tuân thủ tuyệt đối các trigger và `CHECK` constraint trong `server/prisma/custom-constraints.sql`.

## Cấu trúc thư mục

```text
server/src/database/seeds/
├── seed.ts                   # File tổng điều phối (--reset xóa sạch 25 bảng, --check-urls kiểm tra HTTP live)
├── reset.ts                  # Hàm truncate sạch 25 bảng theo thứ tự an toàn (RESTART IDENTITY CASCADE)
├── helpers.ts                # Tiện ích ngày/giờ VN, hoa hồng, PRNG cố định (mulberry32)
├── url-validator.ts          # Kiểm tra cú pháp URL, file ảnh local client/public/images & HTTP remote
├── stats-report.ts           # Thống kê 25 bảng, kiểm tra overlap/quota & xuất data-stats-report.md
├── fetch-osm-venues.ts       # Script lấy dữ liệu sân thể thao Việt Nam từ OpenStreetMap Nominatim
├── users.seed.ts             # 7 tài khoản cốt lõi (ADMIN, PARTNER, USER), mã giới thiệu & log gốc
├── venues.seed.ts            # 5 cụm sân & 10 sân con cốt lõi
├── osm-venues.seed.ts        # Nạp 124 cụm sân OSM đã làm sạch (tên & tỉnh/thành nhất quán)
├── merged-venues.seed.ts     # Nạp thêm dữ liệu cục bộ venues-merged.local.json (nếu có, gitignored)
├── marketplace.seed.ts       # 2 shop, danh mục (+ Nước uống & Điện giải), dụng cụ VN & VenueProduct
├── public-products.seed.ts   # Nạp 11 sản phẩm DummyJSON đã lọc bỏ môn lệch ngữ cảnh VN
├── transactions.seed.ts      # Voucher, Booking, TeamMatch, Order, Payment, Review, Chat mẫu test nhanh
├── analytics.seed.ts         # 4 bài viết SEO cốt lõi
├── history.seed.ts           # Sinh dữ liệu lịch sử 6 tháng (-180..0 ngày) bằng PRNG cố định
├── data/                     # Dữ liệu JSON nguồn đã làm sạch
└── data-stats-report.md      # Báo cáo thống kê mô tả tự động sinh (Mục I.2.3 ECOM430984)
```

## Điều kiện trước khi chạy

1. PostgreSQL đang chạy và đã cấu hình `DATABASE_URL` trong `server/.env`.
2. Đã chạy Prisma migration và áp dụng `server/prisma/custom-constraints.sql`.
3. *(Tùy chọn)* Đặt `SEED_IMAGE_BASE_URL` (mặc định lấy `CLIENT_URL` hoặc `http://localhost:3000`) để trỏ ảnh mẫu về `client/public/images/`.

## Lệnh chạy

```powershell
cd server

# Chạy seed lần đầu (tự động bỏ qua nếu đã có admin@datsanvn.vn)
npm run prisma:seed

# Xóa sạch toàn bộ 25 bảng (RESTART IDENTITY CASCADE) và seed lại từ đầu
npx tsx src/database/seeds/seed.ts --reset

# Xóa sạch, seed lại và kiểm tra trực tiếp HTTP các URL ảnh ngoài
npx tsx src/database/seeds/seed.ts --reset --check-urls
```

## Tài khoản mẫu cố định

Mật khẩu chung cho tất cả tài khoản (bao gồm cả tài khoản lịch sử): **`Password123!`**

| Vai trò | Email | Số dư ví | Ghi chú |
| --- | --- | --- | --- |
| `ADMIN` | `admin@datsanvn.vn` | `0đ` | Quản trị toàn sàn |
| `PARTNER` | `partner1@datsanvn.vn` | `15.000.000đ` | Chủ sân HCM/Đà Nẵng & `Saigon Pro Sport Gear` |
| `PARTNER` | `partner2@datsanvn.vn` | `8.500.000đ` | Chủ sân Hà Nội & `Hanoi Racket & Pickleball Store` |
| `USER` | `user1@datsanvn.vn` | `2.500.000đ` | Có 2 địa chỉ giao hàng, mã giới thiệu `DSV-SEED01` |
| `USER` | `user2@datsanvn.vn` | `1.200.000đ` | Đã tham gia ghép kèo & đánh giá sân |
| `USER` | `user3@datsanvn.vn` | `900.000đ` | Có giỏ hàng mẫu & đơn hàng đang giao |
| `USER` | `user4@datsanvn.vn` | `500.000đ` | Có lịch giữ chỗ `PENDING_HOLD` |

## Dữ liệu test nhanh

- **Mã giảm giá:** `DATSAN50K`, `CHAOHE15`, `GIOVANG20`, `SAIGONSHOP30K`, `REF-SEED-U1` (cùng 12+ mã lịch sử đủ 6 `VoucherCategory`).
- **Mã giới thiệu:** `DSV-SEED01` (của `user1`).
- **Mã kèo:** `KEO-SEED01` (`MATCHED`), `KEO-SEED02` & `KEO-SEED03` (`WAITING_OPPONENT`).
- **Booking mẫu:** `BK26SEED01`..`BK26SEED06` (và 400+ booking lịch sử 6 tháng).
- **Đơn hàng mẫu:** `DH26SEED01` (`DELIVERY`), `DH26SEED02` (`PICKUP_AT_VENUE`), `DH26SEED03` (`SHIPPING`), cùng 240 đơn lịch sử 6 tháng.
- **Thống kê mô tả chi tiết:** Xem file tự động sinh [`data-stats-report.md`](./data-stats-report.md) sau khi chạy seed.
