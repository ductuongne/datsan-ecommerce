# Tiến độ Dự án DatSanVN

## Cụm `identity/` (Phase 1 & Phase 2 — Đã hoàn thành)

- **Phase 1 — `identity/auth`:** Hoàn thiện đăng ký OTP (Redis + email), đăng nhập/đăng xuất (cookie `HttpOnly`, `tokenVersion`, brute-force lockout), làm mới phiên, quên mật khẩu & đổi mật khẩu, kèm `auth.service.test.ts`.
- **Phase 2 — `identity/user`:**
  - Hồ sơ cá nhân (`GET /me`, `PATCH /me`) & Sổ địa chỉ (`GET/POST/PATCH/DELETE /me/addresses`, `PATCH /me/addresses/:addressId/default`) với `FOR NO KEY UPDATE` và invariant tối đa 1 `isDefault: true`.
  - Quản trị User cho `ADMIN` (`GET /`, `PATCH /:id/role`, `PATCH /:id/status`, `POST /:id/unlock`), chặn tự khóa/tự đổi role (`ABAC_DENIED`), thu hồi phiên qua `tokenVersion += 1`, kèm `user.service.test.ts`.
- **Phase 2 — `identity/audit`:**
  - Tra cứu nhật ký bảo mật cho `ADMIN` (`GET /audit-logs`), lọc kết hợp `userId`, `actionType`, `severity`, `from`/`to`, sắp xếp mới nhất trước, kèm `audit.service.test.ts`.
- **Đồng bộ & Mount:** Đã gắn `/auth`, `/users`, `/audit-logs` vào `identity.routes.ts` và đồng bộ đầy đủ `openapi.yaml` + `client/src/types/auth.ts`.

## Cụm `booking-o2o/` & `match-payment/` & Cron Queues (Đã hoàn thành)

- **`booking-o2o/venue`:** Tìm kiếm cụm sân công khai + bán kính GPS (Bounding Box + Haversine `$queryRaw` ≤ 30km), chi tiết theo `slug`, Partner CRUD + tự tạo Shop ngầm (`ensurePartnerShopInTx`), Admin duyệt/tạm ngưng/từ chối (`APPROVE_VENUE`/`SUSPEND_VENUE`), kèm `venue.service.test.ts`.
- **`booking-o2o/court`:** Partner CRUD sân con, validate `pricingRules` không chồng lấn, API lịch trống `GET /venues/:venueId/availability`, export `calculateCourtPrice`, kèm `court.service.test.ts`.
- **`booking-o2o/booking`:** Tạo giữ chỗ 10 phút (`PENDING_HOLD`), áp voucher kèm `slotStartTime`/`slotEndTime`, hủy giữ chỗ nhả voucher, check-in QR HMAC-SHA256 & hoàn tất ca, export `verifyBookingForRental`, `confirmBookingPaidInTx`, `extendBookingHoldInTx`, `expireBookingHoldInTx`, kèm `booking.service.test.ts`.
- **`match-payment/team-match` (25 bảng — thêm `TeamMatchMember`):** Tạo phòng ghép N thành viên theo số suất trước khi đặt sân (`FOR NO KEY UPDATE`), tham gia/rời/hủy phòng, gắn sân `SPLIT_MATCH` (giữ 10 phút đầu cho Host, gia hạn 2h khi Host đóng xong, nút Host trả bù phần còn lại), áp voucher cho từng share, kèm migration `20261217093600_team_match_group_lobby` và `team-match.service.test.ts`.
- **`match-payment/payment`:** Thanh toán ví nội bộ (`WALLET_DEDUCT`), sinh VietQR (`BK`, `ORD`, `SPS`, `SPSA`, `GOPB`, `NAPVI`), webhook SePay chống trùng + `processReferralRewardOnFirstPayment` + Socket.IO sau commit, kèm `payment.service.test.ts`.
- **Cron Queues & `server.ts`:** Đã hoàn thiện & đăng ký `booking-hold-expiry.queue.ts`, `match-auto-cancel.queue.ts`, `split-share-expiry.queue.ts` kèm unit test cho từng queue.

## Hoàn thiện CRUD Admin/Partner & Nâng cấp Dashboard BI (Nhánh `feature/admin-partner-crud-bi`)

- **API & OpenAPI & Unit Tests:**
  - Bổ sung `GET /api/v1/booking-o2o/bookings` (Admin), tham số `search` cho `GET /api/v1/booking-o2o/venues/{venueId}/bookings`, hỗ trợ `scope=all` + bộ lọc (`userId`, `provider`, `search`, `from`, `to`) cho `GET /api/v1/match-payment/payments/transactions`.
  - Bổ sung tổng hợp `provinces` vào `GET /api/v1/seo-analytics/analytics/districts`, đồng bộ `openapi.yaml` và `client/src/types/`.
- **Trang Admin mới:** Thêm `/admin/bookings` (xem chi tiết, hoàn tất ca) và `/admin/transactions` (sổ cái giao dịch, bộ lọc, mã lỗi đối soát) vào sidebar quản trị.
- **Hoàn thiện CRUD & Bộ lọc Admin/Partner:**
  - Admin: bổ sung SĐT/số dư ví/khóa tạm và lý do khóa ở Users; tìm kiếm, lọc tỉnh, modal chi tiết và lý do kiểm duyệt ở Venues/Shops/Reviews; lọc kênh/thanh toán + cập nhật/hủy đơn ở Orders; lọc loại hình/trạng thái + xóa ở Products; cột danh mục cha + `iconUrl` ở Categories; lọc + `seoMetadata` ở Blog.
  - Shared & Partner: chỉnh sửa voucher + `voucherCategory` + khung giờ + `userUsageLimit` + phân trang; chỉnh sửa sân con (`PATCH /courts/:id`); tìm kiếm + chi tiết booking Partner; bật/tắt `isAvailable` tại sân; thư viện ảnh `imageUrls` & lọc sản phẩm; lọc đơn hàng/đánh giá (`Chưa phản hồi`); lọc `venueId` + UTM chart trên Partner Dashboard.
- **Dashboard BI Admin:** Hàng chờ xử lý nhanh (cụm sân/shop chờ duyệt, cảnh báo `CRITICAL` 24h, tỷ lệ thanh toán lỗi), bộ lọc đa chiều (`sportType`, `district`, `utmSource`), panel an toàn vận hành đầy đủ (`errorCodeBreakdown`, tỷ lệ hủy, top IP click ảo & bảo mật), bản đồ choropleth Việt Nam từ `/geo/vietnam.geojson` và xuất CSV UTF-8 BOM.
