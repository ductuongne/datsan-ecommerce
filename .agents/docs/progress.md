# Tiến độ Dự án DatSanVN

## Cụm `identity/` (Phase 1 & Phase 2 — Đã hoàn thành)

- **Phase 1 — `identity/auth`:** Hoàn thiện đăng ký OTP (Redis + email), đăng nhập/đăng xuất (cookie `HttpOnly`, `tokenVersion`, brute-force lockout), làm mới phiên, quên mật khẩu & đổi mật khẩu, kèm `auth.service.test.ts`.
- **Phase 2 — `identity/user`:**
  - Hồ sơ cá nhân (`GET /me`, `PATCH /me`) & Sổ địa chỉ (`GET/POST/PATCH/DELETE /me/addresses`, `PATCH /me/addresses/:addressId/default`) với `FOR NO KEY UPDATE` và invariant tối đa 1 `isDefault: true`.
  - Quản trị User cho `ADMIN` (`GET /`, `PATCH /:id/role`, `PATCH /:id/status`, `POST /:id/unlock`), chặn tự khóa/tự đổi role (`ABAC_DENIED`), thu hồi phiên qua `tokenVersion += 1`, kèm `user.service.test.ts`.
- **Phase 2 — `identity/audit`:**
  - Tra cứu nhật ký bảo mật cho `ADMIN` (`GET /audit-logs`), lọc kết hợp `userId`, `actionType`, `severity`, `from`/`to`, sắp xếp mới nhất trước, kèm `audit.service.test.ts`.
- **Đồng bộ & Mount:** Đã gắn `/auth`, `/users`, `/audit-logs` vào `identity.routes.ts` và đồng bộ đầy đủ `openapi.yaml` + `client/src/types/auth.ts`.
