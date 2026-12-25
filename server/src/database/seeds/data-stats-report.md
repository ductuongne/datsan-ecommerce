# Báo Cáo Thống Kê Mô Tả Dữ Liệu Seed — DatSanVN

> Tự động sinh bởi `server/src/database/seeds/stats-report.ts` vào lúc `2026-12-24T17:09:52.388Z`.
> Phục vụ trực tiếp cho **Mục I.2.3** (mô tả dữ liệu thực nghiệm 6 tháng) trong báo cáo môn **Thương mại điện tử (ECOM430984)**.

## 1. Tổng hợp 25 bảng Prisma

- **Tổng số bản ghi toàn hệ thống:** `9.697`
- **Số lỗi trùng lịch đặt sân (overlap):** `0`
- **Số lỗi vượt hạn mức voucher:** `0`
- **Số sự kiện click ảo (`isSuspiciousClick = true`):** `242`

| Bảng (Model) | Số bản ghi | Từ ngày (min) | Đến ngày (max) |
| --- | ---: | :---: | :---: |
| `User` | 53 | 2026-07-13 | 2026-12-14 |
| `SecurityAuditLog` | 158 | 2026-06-30 | 2026-12-23 |
| `Chat` | 3 | 2026-12-24 | 2026-12-24 |
| `Message` | 7 | 2026-12-24 | 2026-12-24 |
| `Venue` | 641 | 2026-12-24 | 2026-12-24 |
| `Court` | 1325 | - | - |
| `Booking` | 438 | 2026-06-27 | 2026-12-26 |
| `TeamMatch` | 27 | 2026-07-19 | 2026-12-24 |
| `TeamMatchMember` | 14 | 2026-07-20 | 2026-12-24 |
| `SplitPaymentShare` | 26 | 2026-07-20 | 2026-12-24 |
| `PaymentTransaction` | 722 | 2026-06-27 | 2026-12-24 |
| `Shop` | 2 | 2026-12-24 | 2026-12-24 |
| `Category` | 11 | - | - |
| `Product` | 48 | 2026-12-24 | 2026-12-24 |
| `VenueProduct` | 131 | - | - |
| `Cart` | 5 | 2026-12-24 | 2026-12-24 |
| `Order` | 243 | 2026-06-27 | 2026-12-24 |
| `OrderItem` | 418 | - | - |
| `Review` | 84 | 2026-06-28 | 2026-12-23 |
| `Voucher` | 29 | 2026-06-21 | 2026-12-20 |
| `VoucherRedemption` | 145 | 2026-06-27 | 2026-12-25 |
| `ReferralLink` | 17 | 2026-07-03 | 2026-11-29 |
| `ReferralRecord` | 25 | 2026-07-28 | 2026-12-08 |
| `SeoArticle` | 14 | 2026-07-22 | 2026-12-20 |
| `TrafficEventLog` | 5111 | 2026-06-27 | 2026-12-26 |

## 2. Phân bố Booking theo trạng thái

| Trạng thái | Số lượng |
| --- | ---: |
| `PENDING_HOLD` | 20 |
| `CONFIRMED` | 34 |
| `CHECKED_IN` | 1 |
| `COMPLETED` | 318 |
| `CANCELLED` | 65 |

## 3. Phân bố Booking theo môn thể thao (`sportType`)

| Môn thể thao | Số lượng |
| --- | ---: |
| `FOOTBALL` | 218 |
| `BADMINTON` | 96 |
| `PICKLEBALL` | 76 |
| `BASKETBALL` | 28 |
| `TENNIS` | 12 |
| `VOLLEYBALL` | 8 |

## 4. Top 10 khu vực/quận đặt sân (`district`)

| Quận / Huyện | Số booking |
| --- | ---: |
| Quận Bình Thạnh | 77 |
| Quận Hải Châu | 53 |
| Quận Cầu Giấy | 52 |
| Huyện Gia Lâm | 29 |
| Phường Tân Triều | 28 |
| Phường Tam Hiệp | 19 |
| TP. Thủ Đức | 19 |
| Phường Bình Thủy | 19 |
| Phường Lê Chân | 17 |
| Phường Trảng Bom | 12 |

## 5. Phân bố Order theo trạng thái & kênh bán

| Kênh bán (`channel`) | Số đơn |
| --- | ---: |
| `VENUE_PAGE` | 116 |
| `MARKETPLACE` | 127 |

| Trạng thái (`status`) | Số đơn |
| --- | ---: |
| `PENDING` | 12 |
| `CONFIRMED` | 13 |
| `PREPARING` | 7 |
| `SHIPPING` | 13 |
| `COMPLETED` | 167 |
| `CANCELLED` | 31 |

## 6. Phân bố Giao dịch thanh toán (`PaymentTransaction`)

| Trạng thái | Số giao dịch |
| --- | ---: |
| `PAID` | 690 |
| `FAILED` | 32 |

| Loại giao dịch (`transactionType`) | Số giao dịch |
| --- | ---: |
| `PAYMENT` | 648 |
| `WALLET_REFUND` | 53 |
| `WALLET_TOPUP` | 21 |

| Mã lỗi thanh toán (`errorCode`) | Số giao dịch |
| --- | ---: |
| `BOOKING_STATE_CONFLICT` | 6 |
| `UNDERPAID_AMOUNT` | 6 |
| `USER_ACCOUNT_BANNED` | 5 |
| `SHARE_STATE_CONFLICT` | 5 |
| `ORDER_STATE_CONFLICT` | 5 |
| `CHECKSUM_ERR` | 5 |

## 6b. Khung giờ đặt sân (`slotCategory`) & Đánh giá (`Review`)

| Khung giờ | Số booking |
| --- | ---: |
| `OFF_PEAK` | 90 |
| `STANDARD` | 78 |
| `PEAK_HOUR` | 270 |

| Số sao (`rating`) | Số đánh giá |
| --- | ---: |
| 5 ★ | 48 |
| 4 ★ | 30 |
| 3 ★ | 4 |
| 2 ★ | 2 |

## 6c. Phân bố Nhật ký An ninh (`SecurityAuditLog`)

| Mức độ (`severity`) | Số log |
| --- | ---: |
| `INFO` | 85 |
| `WARNING` | 58 |
| `CRITICAL` | 15 |

| Hành động (`actionType`) | Số log |
| --- | ---: |
| `LOGIN_SUCCESS` | 46 |
| `LOGIN_FAILED` | 39 |
| `WALLET_TOPUP` | 21 |
| `ABAC_DENIED` | 19 |
| `ACCOUNT_LOCKED` | 15 |
| `UPDATE_COMMISSION` | 8 |
| `APPROVE_VENUE` | 5 |
| `APPROVE_SHOP` | 4 |
| `WALLET_DEDUCT` | 1 |

## 7. Phân bố TrafficEventLog theo `utmSource` & `eventType`

| Nguồn (`utmSource`) | Số sự kiện |
| --- | ---: |
| `google` | 1576 |
| `facebook` | 1278 |
| `tiktok` | 961 |
| `direct` | 816 |
| `referral` | 480 |

| Loại sự kiện (`eventType`) | Số sự kiện |
| --- | ---: |
| `PAGE_VIEW` | 1737 |
| `ADD_TO_CART` | 819 |
| `VIEW_VENUE` | 787 |
| `BEGIN_CHECKOUT` | 663 |
| `BOOKING_CREATED` | 420 |
| `VIEW_PRODUCT` | 335 |
| `PURCHASE` | 240 |
| `CLICK_REFERRAL` | 110 |

## 7b. Sản phẩm theo Danh mục & Loại hình kinh doanh (`businessType`)

| Danh mục | Loại hình (`businessType`) | Số sản phẩm |
| --- | --- | ---: |
| Bóng chuyền | `BOTH` | 1 |
| Bóng chuyền | `SALE_ONLY` | 1 |
| Bóng đá | `BOTH` | 2 |
| Bóng đá | `RENTAL_ONLY` | 2 |
| Bóng đá | `SALE_ONLY` | 4 |
| Bóng rổ | `BOTH` | 1 |
| Bóng rổ | `SALE_ONLY` | 3 |
| Cầu & Phụ kiện | `SALE_ONLY` | 4 |
| Giày bóng đá | `SALE_ONLY` | 1 |
| Nước uống & Điện giải | `SALE_ONLY` | 10 |
| Pickleball | `BOTH` | 2 |
| Pickleball | `RENTAL_ONLY` | 1 |
| Pickleball | `SALE_ONLY` | 2 |
| Tennis | `BOTH` | 1 |
| Tennis | `SALE_ONLY` | 3 |
| Thể thao khác | `SALE_ONLY` | 5 |
| Vợt cầu lông | `BOTH` | 2 |
| Vợt cầu lông | `RENTAL_ONLY` | 1 |
| Vợt cầu lông | `SALE_ONLY` | 2 |

## 7c. Doanh thu 3 nguồn theo tháng (đơn PAID, không hủy)

| Tháng | Doanh thu sân (đ) | Phụ trợ tại sân (đ) | Sàn TMĐT (đ) | Tổng cộng (đ) |
| --- | ---: | ---: | ---: | ---: |
| 2026-06 | 2.959.000 | 965.000 | 1.260.000 | 5.184.000 |
| 2026-07 | 12.216.500 | 8.635.000 | 15.545.000 | 36.396.500 |
| 2026-08 | 15.302.500 | 22.623.000 | 18.785.000 | 56.710.500 |
| 2026-09 | 19.966.500 | 19.640.000 | 32.053.000 | 71.659.500 |
| 2026-10 | 22.337.000 | 30.922.000 | 38.505.000 | 91.764.000 |
| 2026-11 | 24.360.500 | 14.314.000 | 23.994.000 | 62.668.500 |
| 2026-12 | 25.043.000 | 27.358.000 | 36.152.000 | 88.553.000 |

## 8. Nguồn dữ liệu

- **Cụm sân thực tế tại Việt Nam:** OpenStreetMap (ODbL) qua Nominatim API (`data/osm-venues-vn.json`), đã làm sạch tên và chuẩn hóa tỉnh/thành theo `fullAddress`.
- **Sản phẩm thể thao công khai:** DummyJSON (`data/sports-products.json`), đã loại bỏ 11 sản phẩm lệch ngữ cảnh (bóng chày, cricket, golf, bóng bầu dục Mỹ) và phân loại lại đúng danh mục.
- **Nước uống, dụng cụ thể thao Việt Nam & dữ liệu lịch sử 6 tháng:** Sinh có kiểm soát bằng PRNG cố định (`mulberry32`, seed `20260430`) trong `marketplace.seed.ts` và `history.seed.ts`, tuân thủ 100% ràng buộc PostgreSQL.
