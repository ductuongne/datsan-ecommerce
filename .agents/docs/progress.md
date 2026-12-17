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
