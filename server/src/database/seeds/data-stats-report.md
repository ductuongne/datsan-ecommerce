# Báo Cáo Thống Kê Mô Tả Dữ Liệu Seed — DatSanVN

> Tự động sinh bởi `server/src/database/seeds/stats-report.ts` vào lúc `2026-12-27T18:54:03.997Z`.
> Phục vụ trực tiếp cho **Mục I.2.3** (mô tả dữ liệu thực nghiệm 6 tháng) trong báo cáo môn **Thương mại điện tử (ECOM430984)**.

## 1. Tổng hợp 25 bảng Prisma

- **Tổng số bản ghi toàn hệ thống:** `10.552`
- **Số lỗi trùng lịch đặt sân (overlap):** `0`
- **Số lỗi vượt hạn mức voucher:** `0`
- **Số sự kiện click ảo (`isSuspiciousClick = true`):** `242`

| Bảng (Model) | Số bản ghi | Từ ngày (min) | Đến ngày (max) |
| --- | ---: | :---: | :---: |
| `User` | 53 | 2026-07-17 | 2026-12-18 |
| `SecurityAuditLog` | 158 | 2026-07-05 | 2026-12-27 |
| `Chat` | 3 | 2026-12-27 | 2026-12-27 |
| `Message` | 7 | 2026-12-28 | 2026-12-28 |
| `Venue` | 642 | 2026-12-27 | 2026-12-27 |
| `Court` | 1327 | - | - |
| `Booking` | 438 | 2026-07-01 | 2026-12-28 |
| `TeamMatch` | 27 | 2026-07-26 | 2026-12-28 |
| `TeamMatchMember` | 14 | 2026-07-27 | 2026-12-27 |
| `SplitPaymentShare` | 26 | 2026-07-27 | 2026-12-27 |
| `PaymentTransaction` | 715 | 2026-07-01 | 2026-12-28 |
| `Shop` | 2 | 2026-12-27 | 2026-12-27 |
| `Category` | 11 | - | - |
| `Product` | 50 | 2026-12-27 | 2026-12-27 |
| `VenueProduct` | 131 | - | - |
| `Cart` | 5 | 2026-12-27 | 2026-12-27 |
| `Order` | 243 | 2026-07-01 | 2026-12-28 |
| `OrderItem` | 365 | - | - |
| `Review` | 84 | 2026-07-02 | 2026-12-28 |
| `Voucher` | 29 | 2026-06-25 | 2026-12-24 |
| `VoucherRedemption` | 139 | 2026-07-01 | 2026-12-27 |
| `ReferralLink` | 17 | 2026-07-07 | 2026-12-03 |
| `ReferralRecord` | 25 | 2026-08-01 | 2026-12-12 |
| `SeoArticle` | 14 | 2026-07-26 | 2026-12-24 |
| `TrafficEventLog` | 6027 | 2026-07-01 | 2026-12-27 |

## 2. Phân bố Booking theo trạng thái

| Trạng thái | Số lượng |
| --- | ---: |
| `PENDING_HOLD` | 20 |
| `CONFIRMED` | 33 |
| `CHECKED_IN` | 4 |
| `COMPLETED` | 317 |
| `CANCELLED` | 64 |

## 3. Phân bố Booking theo môn thể thao (`sportType`)

| Môn thể thao | Số lượng |
| --- | ---: |
| `FOOTBALL` | 216 |
| `BADMINTON` | 96 |
| `PICKLEBALL` | 80 |
| `BASKETBALL` | 26 |
| `TENNIS` | 11 |
| `VOLLEYBALL` | 9 |

## 4. Top 10 khu vực/quận đặt sân (`district`)

| Quận / Huyện | Số booking |
| --- | ---: |
| Quận Bình Thạnh | 78 |
| TP. Biên Hòa | 66 |
| Quận Cầu Giấy | 56 |
| Quận Hải Châu | 52 |
| Huyện Gia Lâm | 26 |
| Quận Bình Thủy | 19 |
| TP. Thủ Đức | 17 |
| Huyện Trảng Bom | 15 |
| Quận Hồng Bàng | 14 |
| Huyện Đông Anh | 13 |

## 5. Phân bố Order theo trạng thái & kênh bán

| Kênh bán (`channel`) | Số đơn |
| --- | ---: |
| `VENUE_PAGE` | 116 |
| `MARKETPLACE` | 127 |

| Trạng thái (`status`) | Số đơn |
| --- | ---: |
| `PENDING` | 13 |
| `CONFIRMED` | 9 |
| `PREPARING` | 5 |
| `SHIPPING` | 11 |
| `COMPLETED` | 175 |
| `CANCELLED` | 30 |

## 6. Phân bố Giao dịch thanh toán (`PaymentTransaction`)

| Trạng thái | Số giao dịch |
| --- | ---: |
| `PAID` | 683 |
| `FAILED` | 32 |

| Loại giao dịch (`transactionType`) | Số giao dịch |
| --- | ---: |
| `PAYMENT` | 645 |
| `WALLET_REFUND` | 49 |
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
| `OFF_PEAK` | 92 |
| `STANDARD` | 86 |
| `PEAK_HOUR` | 260 |

| Số sao (`rating`) | Số đánh giá |
| --- | ---: |
| 5 ★ | 52 |
| 4 ★ | 23 |
| 3 ★ | 4 |
| 2 ★ | 2 |
| 1 ★ | 3 |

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
| `UPDATE_COMMISSION` | 5 |
| `HIDE_REVIEW` | 5 |
| `APPROVE_VENUE` | 4 |
| `APPROVE_SHOP` | 3 |
| `WALLET_DEDUCT` | 1 |

## 7. Phân bố TrafficEventLog theo `utmSource` & `eventType`

| Nguồn (`utmSource`) | Số sự kiện |
| --- | ---: |
| `google` | 1886 |
| `facebook` | 1433 |
| `tiktok` | 1210 |
| `direct` | 922 |
| `referral` | 576 |

| Loại sự kiện (`eventType`) | Số sự kiện |
| --- | ---: |
| `PAGE_VIEW` | 1787 |
| `SEARCH_VENUE` | 1006 |
| `ADD_TO_CART` | 808 |
| `VIEW_VENUE` | 789 |
| `BEGIN_CHECKOUT` | 671 |
| `BOOKING_CREATED` | 338 |
| `VIEW_PRODUCT` | 321 |
| `PURCHASE` | 197 |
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
| 2026-07 | 13.254.000 | 3.705.000 | 15.252.000 | 32.211.000 |
| 2026-08 | 14.330.000 | 1.828.000 | 30.758.000 | 46.916.000 |
| 2026-09 | 18.523.000 | 4.583.000 | 43.010.000 | 66.116.000 |
| 2026-10 | 20.504.000 | 2.985.000 | 26.084.000 | 49.573.000 |
| 2026-11 | 24.247.000 | 2.854.000 | 29.428.000 | 56.529.000 |
| 2026-12 | 31.318.500 | 4.505.000 | 45.588.000 | 81.411.500 |

## 8. Nguồn dữ liệu

- **Cụm sân thực tế tại Việt Nam:** OpenStreetMap (ODbL) qua Nominatim API (`data/osm-venues-vn.json`), đã làm sạch tên và chuẩn hóa tỉnh/thành theo `fullAddress`.
- **Sản phẩm thể thao công khai:** DummyJSON (`data/sports-products.json`), đã loại bỏ 11 sản phẩm lệch ngữ cảnh (bóng chày, cricket, golf, bóng bầu dục Mỹ) và phân loại lại đúng danh mục.
- **Nước uống, dụng cụ thể thao Việt Nam & dữ liệu lịch sử 6 tháng:** Sinh có kiểm soát bằng PRNG cố định (`mulberry32`, seed `20260430`) trong `marketplace.seed.ts` và `history.seed.ts`, tuân thủ 100% ràng buộc PostgreSQL.
