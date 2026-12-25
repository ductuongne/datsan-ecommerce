# Báo Cáo Thống Kê Mô Tả Dữ Liệu Seed — DatSanVN

> Tự động sinh bởi `server/src/database/seeds/stats-report.ts` vào lúc `2026-12-25T16:09:18.330Z`.
> Phục vụ trực tiếp cho **Mục I.2.3** (mô tả dữ liệu thực nghiệm 6 tháng) trong báo cáo môn **Thương mại điện tử (ECOM430984)**.

## 1. Tổng hợp 25 bảng Prisma

- **Tổng số bản ghi toàn hệ thống:** `10.753`
- **Số lỗi trùng lịch đặt sân (overlap):** `0`
- **Số lỗi vượt hạn mức voucher:** `0`
- **Số sự kiện click ảo (`isSuspiciousClick = true`):** `242`

| Bảng (Model) | Số bản ghi | Từ ngày (min) | Đến ngày (max) |
| --- | ---: | :---: | :---: |
| `User` | 53 | 2026-07-14 | 2026-12-15 |
| `SecurityAuditLog` | 158 | 2026-07-08 | 2026-12-24 |
| `Chat` | 3 | 2026-12-25 | 2026-12-25 |
| `Message` | 7 | 2026-12-25 | 2026-12-25 |
| `Venue` | 641 | 2026-12-25 | 2026-12-25 |
| `Court` | 1325 | - | - |
| `Booking` | 438 | 2026-06-28 | 2026-12-25 |
| `TeamMatch` | 27 | 2026-07-20 | 2026-12-25 |
| `TeamMatchMember` | 14 | 2026-07-21 | 2026-12-25 |
| `SplitPaymentShare` | 26 | 2026-07-21 | 2026-12-25 |
| `PaymentTransaction` | 715 | 2026-06-28 | 2026-12-25 |
| `Shop` | 2 | 2026-12-25 | 2026-12-25 |
| `Category` | 11 | - | - |
| `Product` | 50 | 2026-12-25 | 2026-12-25 |
| `VenueProduct` | 131 | - | - |
| `Cart` | 5 | 2026-12-25 | 2026-12-25 |
| `Order` | 243 | 2026-06-28 | 2026-12-25 |
| `OrderItem` | 427 | - | - |
| `Review` | 84 | 2026-06-29 | 2026-12-24 |
| `Voucher` | 29 | 2026-06-22 | 2026-12-21 |
| `VoucherRedemption` | 149 | 2026-06-28 | 2026-12-25 |
| `ReferralLink` | 17 | 2026-07-04 | 2026-11-30 |
| `ReferralRecord` | 25 | 2026-07-29 | 2026-12-09 |
| `SeoArticle` | 14 | 2026-07-23 | 2026-12-21 |
| `TrafficEventLog` | 6159 | 2026-06-28 | 2026-12-25 |

## 2. Phân bố Booking theo trạng thái

| Trạng thái | Số lượng |
| --- | ---: |
| `PENDING_HOLD` | 20 |
| `CONFIRMED` | 36 |
| `CHECKED_IN` | 1 |
| `COMPLETED` | 319 |
| `CANCELLED` | 62 |

## 3. Phân bố Booking theo môn thể thao (`sportType`)

| Môn thể thao | Số lượng |
| --- | ---: |
| `FOOTBALL` | 212 |
| `BADMINTON` | 97 |
| `PICKLEBALL` | 83 |
| `BASKETBALL` | 25 |
| `TENNIS` | 13 |
| `VOLLEYBALL` | 8 |

## 4. Top 10 khu vực/quận đặt sân (`district`)

| Quận / Huyện | Số booking |
| --- | ---: |
| Quận Bình Thạnh | 76 |
| TP. Biên Hòa | 62 |
| Quận Hải Châu | 56 |
| Quận Cầu Giấy | 53 |
| Huyện Gia Lâm | 36 |
| Quận Bình Thủy | 22 |
| TP. Thủ Đức | 21 |
| Huyện Trảng Bom | 13 |
| Xã Thư Lâm | 11 |
| Quận Lê Chân | 10 |

## 5. Phân bố Order theo trạng thái & kênh bán

| Kênh bán (`channel`) | Số đơn |
| --- | ---: |
| `VENUE_PAGE` | 116 |
| `MARKETPLACE` | 127 |

| Trạng thái (`status`) | Số đơn |
| --- | ---: |
| `PENDING` | 14 |
| `CONFIRMED` | 11 |
| `PREPARING` | 9 |
| `SHIPPING` | 11 |
| `COMPLETED` | 165 |
| `CANCELLED` | 33 |

## 6. Phân bố Giao dịch thanh toán (`PaymentTransaction`)

| Trạng thái | Số giao dịch |
| --- | ---: |
| `PAID` | 683 |
| `FAILED` | 32 |

| Loại giao dịch (`transactionType`) | Số giao dịch |
| --- | ---: |
| `PAYMENT` | 644 |
| `WALLET_REFUND` | 50 |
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
| `OFF_PEAK` | 94 |
| `STANDARD` | 76 |
| `PEAK_HOUR` | 268 |

| Số sao (`rating`) | Số đánh giá |
| --- | ---: |
| 5 ★ | 47 |
| 4 ★ | 30 |
| 3 ★ | 5 |
| 2 ★ | 1 |
| 1 ★ | 1 |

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
| `APPROVE_SHOP` | 6 |
| `UPDATE_COMMISSION` | 4 |
| `APPROVE_VENUE` | 4 |
| `HIDE_REVIEW` | 3 |
| `WALLET_DEDUCT` | 1 |

## 7. Phân bố TrafficEventLog theo `utmSource` & `eventType`

| Nguồn (`utmSource`) | Số sự kiện |
| --- | ---: |
| `google` | 1884 |
| `facebook` | 1535 |
| `tiktok` | 1229 |
| `direct` | 952 |
| `referral` | 559 |

| Loại sự kiện (`eventType`) | Số sự kiện |
| --- | ---: |
| `PAGE_VIEW` | 1787 |
| `SEARCH_VENUE` | 1009 |
| `ADD_TO_CART` | 810 |
| `VIEW_VENUE` | 794 |
| `BEGIN_CHECKOUT` | 671 |
| `BOOKING_CREATED` | 420 |
| `VIEW_PRODUCT` | 318 |
| `PURCHASE` | 240 |
| `CLICK_REFERRAL` | 110 |

## 7b. Sản phẩm theo Danh mục & Loại hình kinh doanh (`businessType`)

| Danh mục | Loại hình (`businessType`) | Số sản phẩm |
| --- | --- | ---: |
| Bóng chuyền | `BOTH` | 1 |
| Bóng chuyền | `SALE_ONLY` | 1 |
| Bóng đá | `BOTH` | 3 |
| Bóng đá | `RENTAL_ONLY` | 2 |
| Bóng đá | `SALE_ONLY` | 4 |
| Bóng rổ | `BOTH` | 1 |
| Bóng rổ | `SALE_ONLY` | 3 |
| Cầu & Phụ kiện | `SALE_ONLY` | 4 |
| Giày bóng đá | `SALE_ONLY` | 1 |
| Nước uống & Điện giải | `SALE_ONLY` | 10 |
| Pickleball | `BOTH` | 2 |
| Pickleball | `RENTAL_ONLY` | 1 |
| Pickleball | `SALE_ONLY` | 3 |
| Tennis | `BOTH` | 1 |
| Tennis | `SALE_ONLY` | 3 |
| Thể thao khác | `SALE_ONLY` | 5 |
| Vợt cầu lông | `BOTH` | 2 |
| Vợt cầu lông | `RENTAL_ONLY` | 1 |
| Vợt cầu lông | `SALE_ONLY` | 2 |

## 7c. Doanh thu 3 nguồn theo tháng (đơn PAID, không hủy)

| Tháng | Doanh thu sân (đ) | Phụ trợ tại sân (đ) | Sàn TMĐT (đ) | Tổng cộng (đ) |
| --- | ---: | ---: | ---: | ---: |
| 2026-06 | 3.039.000 | 10.880.000 | 2.420.000 | 16.339.000 |
| 2026-07 | 12.186.500 | 22.619.000 | 12.807.000 | 47.612.500 |
| 2026-08 | 14.071.750 | 3.707.000 | 21.739.000 | 39.517.750 |
| 2026-09 | 20.131.500 | 11.170.000 | 25.482.000 | 56.783.500 |
| 2026-10 | 22.797.000 | 8.092.500 | 32.850.000 | 63.739.500 |
| 2026-11 | 22.998.000 | 31.849.000 | 28.080.000 | 82.927.000 |
| 2026-12 | 24.659.500 | 24.147.800 | 38.246.000 | 87.053.300 |

## 8. Nguồn dữ liệu

- **Cụm sân thực tế tại Việt Nam:** OpenStreetMap (ODbL) qua Nominatim API (`data/osm-venues-vn.json`), đã làm sạch tên và chuẩn hóa tỉnh/thành theo `fullAddress`.
- **Sản phẩm thể thao công khai:** DummyJSON (`data/sports-products.json`), đã loại bỏ 11 sản phẩm lệch ngữ cảnh (bóng chày, cricket, golf, bóng bầu dục Mỹ) và phân loại lại đúng danh mục.
- **Nước uống, dụng cụ thể thao Việt Nam & dữ liệu lịch sử 6 tháng:** Sinh có kiểm soát bằng PRNG cố định (`mulberry32`, seed `20260430`) trong `marketplace.seed.ts` và `history.seed.ts`, tuân thủ 100% ràng buộc PostgreSQL.
