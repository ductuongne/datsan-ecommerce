# Báo Cáo Thống Kê Mô Tả Dữ Liệu Seed — DatSanVN

> Tự động sinh bởi `server/src/database/seeds/stats-report.ts` vào lúc `2026-12-29T13:27:38.386Z`.
> Phục vụ trực tiếp cho **Mục I.2.3** (mô tả dữ liệu thực nghiệm 6 tháng) trong báo cáo môn **Thương mại điện tử (ECOM430984)**.

## 1. Tổng hợp 27 bảng Prisma

- **Tổng số bản ghi toàn hệ thống:** `10.760`
- **Số lỗi trùng lịch đặt sân (overlap):** `0`
- **Số lỗi vượt hạn mức voucher:** `0`
- **Số sự kiện click ảo (`isSuspiciousClick = true`):** `242`

| Bảng (Model) | Số bản ghi | Từ ngày (min) | Đến ngày (max) |
| --- | ---: | :---: | :---: |
| `User` | 53 | 2026-07-18 | 2026-12-19 |
| `SecurityAuditLog` | 221 | 2026-07-05 | 2026-12-29 |
| `Chat` | 3 | 2026-12-29 | 2026-12-29 |
| `Message` | 7 | 2026-12-29 | 2026-12-29 |
| `Venue` | 642 | 2026-12-29 | 2026-12-29 |
| `Court` | 1327 | - | - |
| `Booking` | 438 | 2026-07-02 | 2026-12-29 |
| `TeamMatch` | 27 | 2026-07-24 | 2026-12-29 |
| `TeamMatchMember` | 14 | 2026-07-25 | 2026-12-29 |
| `SplitPaymentShare` | 26 | 2026-07-25 | 2026-12-29 |
| `PaymentTransaction` | 740 | 2026-07-02 | 2026-12-29 |
| `Shop` | 2 | 2026-12-29 | 2026-12-29 |
| `Category` | 11 | - | - |
| `Product` | 50 | 2026-12-29 | 2026-12-29 |
| `VenueProduct` | 131 | - | - |
| `Cart` | 5 | 2026-12-29 | 2026-12-29 |
| `Order` | 259 | 2026-07-02 | 2026-12-29 |
| `OrderItem` | 388 | - | - |
| `ReturnRequest` | 27 | 2026-07-09 | 2026-12-28 |
| `ReturnMedia` | 56 | 2026-07-09 | 2026-12-28 |
| `Review` | 84 | 2026-07-03 | 2026-12-29 |
| `Voucher` | 29 | 2026-06-26 | 2026-12-25 |
| `VoucherRedemption` | 145 | 2026-07-02 | 2026-12-29 |
| `ReferralLink` | 17 | 2026-07-08 | 2026-12-04 |
| `ReferralRecord` | 25 | 2026-08-02 | 2026-12-13 |
| `SeoArticle` | 14 | 2026-07-27 | 2026-12-25 |
| `TrafficEventLog` | 6019 | 2026-07-02 | 2026-12-29 |

## 2. Phân bố Booking theo trạng thái

| Trạng thái | Số lượng |
| --- | ---: |
| `PENDING_HOLD` | 20 |
| `CONFIRMED` | 33 |
| `CHECKED_IN` | 4 |
| `COMPLETED` | 319 |
| `CANCELLED` | 62 |

## 3. Phân bố Booking theo môn thể thao (`sportType`)

| Môn thể thao | Số lượng |
| --- | ---: |
| `FOOTBALL` | 227 |
| `BADMINTON` | 91 |
| `PICKLEBALL` | 73 |
| `BASKETBALL` | 26 |
| `TENNIS` | 12 |
| `VOLLEYBALL` | 9 |

## 4. Top 10 khu vực/quận đặt sân (`district`)

| Quận / Huyện | Số booking |
| --- | ---: |
| Quận Bình Thạnh | 72 |
| TP. Biên Hòa | 72 |
| Quận Hải Châu | 54 |
| Quận Cầu Giấy | 52 |
| Huyện Gia Lâm | 31 |
| TP. Thủ Đức | 18 |
| Quận Bình Thủy | 17 |
| Quận Lê Chân | 16 |
| Huyện Trảng Bom | 15 |
| Huyện Đông Anh | 10 |

## 5. Phân bố Order theo trạng thái & kênh bán

| Kênh bán (`channel`) | Số đơn |
| --- | ---: |
| `VENUE_PAGE` | 120 |
| `MARKETPLACE` | 139 |

| Trạng thái (`status`) | Số đơn |
| --- | ---: |
| `PENDING` | 15 |
| `CONFIRMED` | 7 |
| `PREPARING` | 8 |
| `SHIPPING` | 11 |
| `COMPLETED` | 165 |
| `CANCELLED` | 37 |
| `DELIVERED` | 16 |

## 5b. Phân bố Yêu cầu trả hàng (`ReturnRequest`) & Chu trình giao hàng

- **Số đơn `PAID` (`DELIVERED`/`COMPLETED`) có ghi nhận `deliveredAt`:** `168`

| Trạng thái (`ReturnStatus`) | Số yêu cầu |
| --- | ---: |
| `PENDING` | 7 |
| `REFUNDED` | 12 |
| `REJECTED` | 5 |
| `CANCELLED` | 3 |

## 6. Phân bố Giao dịch thanh toán (`PaymentTransaction`)

| Trạng thái | Số giao dịch |
| --- | ---: |
| `PAID` | 708 |
| `FAILED` | 32 |

| Loại giao dịch (`transactionType`) | Số giao dịch |
| --- | ---: |
| `PAYMENT` | 656 |
| `WALLET_REFUND` | 63 |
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
| `STANDARD` | 87 |
| `PEAK_HOUR` | 259 |

| Số sao (`rating`) | Số đánh giá |
| --- | ---: |
| 5 ★ | 48 |
| 4 ★ | 29 |
| 3 ★ | 5 |
| 2 ★ | 2 |

## 6c. Phân bố Nhật ký An ninh (`SecurityAuditLog`)

| Mức độ (`severity`) | Số log |
| --- | ---: |
| `INFO` | 148 |
| `WARNING` | 58 |
| `CRITICAL` | 15 |

| Hành động (`actionType`) | Số log |
| --- | ---: |
| `WALLET_REFUND` | 63 |
| `LOGIN_SUCCESS` | 46 |
| `LOGIN_FAILED` | 39 |
| `WALLET_TOPUP` | 21 |
| `ABAC_DENIED` | 19 |
| `ACCOUNT_LOCKED` | 15 |
| `APPROVE_SHOP` | 7 |
| `APPROVE_VENUE` | 6 |
| `UPDATE_COMMISSION` | 3 |
| `HIDE_REVIEW` | 1 |
| `WALLET_DEDUCT` | 1 |

## 7. Phân bố TrafficEventLog theo `utmSource` & `eventType`

| Nguồn (`utmSource`) | Số sự kiện |
| --- | ---: |
| `google` | 1914 |
| `facebook` | 1482 |
| `tiktok` | 1178 |
| `direct` | 864 |
| `referral` | 581 |

| Loại sự kiện (`eventType`) | Số sự kiện |
| --- | ---: |
| `PAGE_VIEW` | 1787 |
| `SEARCH_VENUE` | 1005 |
| `ADD_TO_CART` | 809 |
| `VIEW_VENUE` | 789 |
| `BEGIN_CHECKOUT` | 671 |
| `BOOKING_CREATED` | 340 |
| `VIEW_PRODUCT` | 320 |
| `PURCHASE` | 188 |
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
| 2026-07 | 14.045.000 | 1.113.000 | 15.895.000 | 31.053.000 |
| 2026-08 | 13.859.000 | 496.000 | 20.948.000 | 35.303.000 |
| 2026-09 | 16.837.000 | 2.982.000 | 42.566.000 | 62.385.000 |
| 2026-10 | 22.035.000 | 3.823.000 | 28.366.000 | 54.224.000 |
| 2026-11 | 27.817.000 | 7.885.000 | 30.728.000 | 66.430.000 |
| 2026-12 | 31.778.500 | 9.540.000 | 67.397.000 | 108.715.500 |

## 8. Nguồn dữ liệu

- **Cụm sân thực tế tại Việt Nam:** OpenStreetMap (ODbL) qua Nominatim API (`data/osm-venues-vn.json`), đã làm sạch tên và chuẩn hóa tỉnh/thành theo `fullAddress`.
- **Sản phẩm thể thao công khai:** DummyJSON (`data/sports-products.json`), đã loại bỏ 11 sản phẩm lệch ngữ cảnh (bóng chày, cricket, golf, bóng bầu dục Mỹ) và phân loại lại đúng danh mục.
- **Nước uống, dụng cụ thể thao Việt Nam & dữ liệu lịch sử 6 tháng:** Sinh có kiểm soát bằng PRNG cố định (`mulberry32`, seed `20260430`) trong `marketplace.seed.ts` và `history.seed.ts`, tuân thủ 100% ràng buộc PostgreSQL.
