# Backend Rules — DatSanVN

## 1. Kiến trúc 
- **Tầng 1 — Route Handler (`src/app/api/**/route.ts`):** Chỉ thực hiện 4 việc: (1) Auth/RBAC/CSRF/RateLimit, (2) Validate input bằng `zod` (`src/lib/validations/`), (3) Gọi 1 hàm trong `src/services/`, (4) Trả JSON response chuẩn. Cấm import `prisma` hoặc viết logic tính toán/nghiệp vụ trong Route Handler.
- **Tầng 2 — Service (`src/services/*.service.ts`):** Chứa quy tắc nghiệp vụ, chuyển trạng thái và điều phối.
- **Tầng 3 — Repository (`src/repositories/*.repo.ts`):** Nơi duy nhất import `prisma` từ `@/lib/prisma`. Mọi hàm nhận tham số cuối `db: Db = prisma` để dùng được cả ngoài lẫn trong transaction. `src/repositories/tx.ts` là nơi duy nhất gọi `prisma.$transaction()`.


## 2. Đồng bộ đặc tả API
- **Bắt buộc cập nhật `openapi.yaml` ngay trong cùng lượt sửa code** mỗi khi thêm endpoint mới, đổi path/method, sửa schema request/response, đổi mã trạng thái HTTP hoặc thêm mã lỗi nghiệp vụ.
- Không để tồn tại endpoint trong `src/app/api/` mà thiếu mô tả trong `openapi.yaml` hoặc ngược lại.

## 3. Chuẩn API Response, Kiểu tiền tệ & Dữ liệu nhạy cảm
- **Format JSON thống nhất:**
  - Thành công: `{ data: ..., meta?: ... }`
  - Lỗi: `{ error: { code: "...", message: "..."} }`
- **Mã HTTP:** `200`, `201`, `400` (sai input), `401` (chưa đăng nhập), `403` (sai role / IDOR), `404`, `409` (trùng slot / hết tồn kho / hết voucher), `429` (rate limit), `500`.
- **Tiền tệ:** Mọi cột tiền là số nguyên `Int` (VND). Mọi phép tính `%` hoặc chia đều phải làm tròn nguyên (`Math.floor` / `Math.round`) và chặn âm `Math.max(0, total)`.
- **Bảo vệ dữ liệu:** Luôn dùng `src/repositories/selects.ts` để loại bỏ `passwordHash` khỏi mọi truy vấn `User`. Không trả stack trace hoặc raw Prisma error ra response.

## 4. Auth, RBAC, CSRF & Audit Log
- Hash mật khẩu bằng `bcryptjs`; ký/xác thực JWT bằng `jose` (`HttpOnly`, `Secure` ở prod, `SameSite=Lax`).
- Kiểm tra quyền 2 lớp:
  1. `src/proxy.ts` (Next.js 16) chặn sớm theo prefix route (`/tai-khoan/*`, `/owner/*`, `/admin/*`).
  2. Route Handler xác thực lại session và quyền sở hữu tài nguyên; riêng `ADMIN` có toàn quyền quản trị. Vi phạm IDOR → trả `403` + ghi `SecurityAuditLog`.
- Kiểm tra `Origin` / `Referer` chống CSRF cho mọi `POST` / `PUT` / `PATCH` / `DELETE` (trừ `/api/webhooks/sepay` và cron nội bộ).
- Áp dụng Rate Limit cho `/api/auth/login`, `/api/auth/register`, `/api/bookings`, `/api/matches`.
- Sanitize `BlogPost.contentMarkdown` bằng `sanitize-html` trước khi lưu DB; cấu hình HTTP Security Headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`) trong `next.config.ts`.
