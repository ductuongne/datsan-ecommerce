# Báo Cáo Thống Kê Mô Tả Dữ Liệu Seed — DatSanVN

> Tự động sinh bởi `server/src/database/seeds/stats-report.ts` vào lúc `2026-12-24T16:20:18.248Z`.
> Phục vụ trực tiếp cho **Mục I.2.3** (mô tả dữ liệu thực nghiệm 6 tháng) trong báo cáo môn **Thương mại điện tử (ECOM430984)**.

## 1. Tổng hợp 25 bảng Prisma

- **Tổng số bản ghi toàn hệ thống:** `10.040`
- **Số lỗi trùng lịch đặt sân (overlap):** `0`
- **Số lỗi vượt hạn mức voucher:** `0`
- **Số sự kiện click ảo (`isSuspiciousClick = true`):** `242`

| Bảng (Model) | Số bản ghi | Từ ngày (min) | Đến ngày (max) |
| --- | ---: | :---: | :---: |
| `User` | 53 | 2026-07-13 | 2026-12-14 |
| `SecurityAuditLog` | 158 | 2026-06-29 | 2026-12-23 |
| `Chat` | 3 | 2026-12-24 | 2026-12-24 |
| `Message` | 7 | 2026-12-24 | 2026-12-24 |
| `Venue` | 641 | 2026-12-24 | 2026-12-24 |
| `Court` | 1325 | - | - |
| `Booking` | 438 | 2026-06-26 | 2026-12-26 |
| `TeamMatch` | 27 | 2026-07-13 | 2026-12-24 |
| `TeamMatchMember` | 14 | 2026-07-14 | 2026-12-24 |
| `SplitPaymentShare` | 26 | 2026-07-14 | 2026-12-24 |
| `PaymentTransaction` | 721 | 2026-06-26 | 2026-12-24 |
| `Shop` | 2 | 2026-12-24 | 2026-12-24 |
| `Category` | 11 | - | - |
| `Product` | 48 | 2026-12-24 | 2026-12-24 |
| `VenueProduct` | 131 | - | - |
| `Cart` | 5 | 2026-12-24 | 2026-12-24 |
| `Order` | 243 | 2026-06-28 | 2026-12-24 |
| `OrderItem` | 366 | - | - |
| `Review` | 84 | 2026-07-06 | 2026-12-24 |
| `Voucher` | 29 | 2026-06-21 | 2026-12-20 |
| `VoucherRedemption` | 132 | 2026-06-28 | 2026-12-26 |
| `ReferralLink` | 17 | 2026-07-03 | 2026-11-29 |
| `ReferralRecord` | 25 | 2026-07-28 | 2026-12-08 |
| `SeoArticle` | 14 | 2026-07-22 | 2026-12-20 |
| `TrafficEventLog` | 5520 | 2026-06-26 | 2026-12-26 |

## 2. Phân bố Booking theo trạng thái

| Trạng thái | Số lượng |
| --- | ---: |
| `PENDING_HOLD` | 20 |
| `CONFIRMED` | 22 |
| `CHECKED_IN` | 2 |
| `COMPLETED` | 330 |
| `CANCELLED` | 64 |

## 3. Phân bố Booking theo môn thể thao (`sportType`)

| Môn thể thao | Số lượng |
| --- | ---: |
| `FOOTBALL` | 143 |
| `BADMINTON` | 121 |
| `PICKLEBALL` | 94 |
| `BASKETBALL` | 33 |
| `TENNIS` | 33 |
| `VOLLEYBALL` | 14 |

## 4. Top 10 khu vực/quận đặt sân (`district`)

| Quận / Huyện | Số booking |
| --- | ---: |
| Trung tâm | 66 |
| Xã Gia Lâm | 62 |
| Phường Bình Trưng | 23 |
| Cầu Giấy | 15 |
| Phường Bạch Mai | 14 |
| Phường Phương Liệt | 9 |
| Phường Tân Hưng | 9 |
| Hoàng Mai | 8 |
| Phường Bồ Đề | 8 |
| Phường Cầu Giấy | 8 |

## 5. Phân bố Order theo trạng thái & kênh bán

| Kênh bán (`channel`) | Số đơn |
| --- | ---: |
| `VENUE_PAGE` | 14 |
| `MARKETPLACE` | 229 |

| Trạng thái (`status`) | Số đơn |
| --- | ---: |
| `PENDING` | 13 |
| `CONFIRMED` | 9 |
| `PREPARING` | 5 |
| `SHIPPING` | 9 |
| `COMPLETED` | 169 |
| `CANCELLED` | 38 |

## 6. Phân bố Giao dịch thanh toán (`PaymentTransaction`)

| Trạng thái | Số giao dịch |
| --- | ---: |
| `PAID` | 689 |
| `FAILED` | 32 |

## 7. Phân bố TrafficEventLog theo `utmSource` & `eventType`

| Nguồn (`utmSource`) | Số sự kiện |
| --- | ---: |
| `google` | 1813 |
| `facebook` | 1342 |
| `tiktok` | 911 |
| `direct` | 785 |
| `referral` | 669 |

| Loại sự kiện (`eventType`) | Số sự kiện |
| --- | ---: |
| `PAGE_VIEW` | 1839 |
| `ADD_TO_CART` | 921 |
| `VIEW_VENUE` | 779 |
| `BEGIN_CHECKOUT` | 767 |
| `VIEW_PRODUCT` | 444 |
| `BOOKING_CREATED` | 420 |
| `PURCHASE` | 240 |
| `CLICK_REFERRAL` | 110 |

## 8. Nguồn dữ liệu

- **Cụm sân thực tế tại Việt Nam:** OpenStreetMap (ODbL) qua Nominatim API (`data/osm-venues-vn.json`), đã làm sạch tên và chuẩn hóa tỉnh/thành theo `fullAddress`.
- **Sản phẩm thể thao công khai:** DummyJSON (`data/sports-products.json`), đã loại bỏ 11 sản phẩm lệch ngữ cảnh (bóng chày, cricket, golf, bóng bầu dục Mỹ) và phân loại lại đúng danh mục.
- **Nước uống, dụng cụ thể thao Việt Nam & dữ liệu lịch sử 6 tháng:** Sinh có kiểm soát bằng PRNG cố định (`mulberry32`, seed `20260430`) trong `marketplace.seed.ts` và `history.seed.ts`, tuân thủ 100% ràng buộc PostgreSQL.
