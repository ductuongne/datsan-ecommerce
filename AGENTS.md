# AGENTS.md - DatSanVN

Sàn đặt sân thể thao O2O + TMĐT & cho thuê dụng cụ toàn Việt Nam. 3 vai trò: `USER`, `PARTNER`, `ADMIN`.
Ngôn ngữ: giao tiếp với người dùng bằng tiếng Việt; code, tên biến, commit message bằng tiếng Anh.

## Lệnh
- Chỉ chạy `npm run dev` trong `client/` hoặc `server/` khi cần. Cấm `npm run build` và `npm run start` trừ khi được yêu cầu.
- Sau khi xong nhiệm vụ, bắt buộc chạy `npx tsc --noEmit` và `npm run lint` tại thư mục bị sửa (`client/` và/hoặc `server/`).
- Prisma 7 (chạy trong `server/`):
  - `npx prisma validate` và `npx prisma generate` được chạy tự do.
  - `npx prisma migrate dev` phải hỏi trước: chạy `--create-only`, nối `server/prisma/custom-constraints.sql` vào cuối file `migration.sql` vừa sinh rồi mới apply.
- Cài dependency mới (`npm install <tên>`) cần hỏi trước, nêu rõ lý do.
- Sau khi xong nhiệm vụ, bắt buộc chạy `npx tsc --noEmit`, `npm run lint` và `npm test` tại `server/` (hoặc `npx tsc --noEmit` và `npm run lint` tại `client/`).

## Kiến trúc & Stack
- **Monorepo 2 phần độc lập:** `client/` (Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, Leaflet, ECharts, Socket.IO Client) và `server/` (Express 5 Modular Backend TypeScript, PostgreSQL 14+, Prisma 7 với 24 bảng, Redis, Socket.IO, `node-cron`).
- Alias `@/*` -> `./src/*` trong từng thư mục `client/` và `server/`. Không bật React Compiler, Cache Components, agent feedback.

## Nguyên tắc cốt lõi & Bảo mật
- Tách ranh giới `client/` và `server/`: `client/` chỉ xử lý giao diện; `server/` giữ toàn bộ nghiệp vụ, phân quyền và kết nối DB duy nhất qua `prisma` tại `server/src/database/prisma.ts`.
- Không tin dữ liệu từ client: giá, tồn kho, hoa hồng, quyền hạn và trạng thái thanh toán luôn tính và kiểm tra tại `server/`.
- Tiền tệ VND lưu `BigInt` ở DB và truyền dạng chuỗi qua JSON API; luôn làm tròn nguyên và chặn âm.
- Auth lưu trong cookie `HttpOnly` (`access_token`, `refresh_token`) đặt từ server; cấm lưu token ở `localStorage`/`sessionStorage`.

## Không được làm
- Sửa `server/prisma/schema.prisma`, `server/prisma/custom-constraints.sql` hoặc tự ý đổi cấu trúc thư mục lớn khi chưa được đồng ý.
- Không cần viết nhiều comment giải thích, nếu cần thì chỉ cần nêu nó làm gì.
- Hardcode secret, key, URL kết nối vào code; sửa `.next/`, `server/src/generated/`; sửa hoặc commit `.env*`.
- Lách luật: làm giả kết quả, giấu lỗi, dùng `any`, `@ts-ignore` hay `eslint-disable` để né kiểm tra.

## Quy trình
- Thay đổi lớn: nêu kế hoạch gồm danh sách file sẽ tạo/sửa, chờ xác nhận rồi mới làm.
- Việc nhỏ: làm luôn, cuối cùng tóm tắt ngắn gọn đã sửa gì. Sau nhiệm vụ lớn, cập nhật `.agents/docs/progress.md` và `.agents/docs/decisions.md`.
- Khi thêm/sửa/xóa endpoint hoặc DTO API, cập nhật `openapi.yaml` và `client/src/types/` trong cùng lượt sửa.
- Không chắc về nghiệp vụ thì hỏi lại, đừng tự suy diễn.
- Khi tạo mới hoặc sửa logic nghiệp vụ ở `server/`, bắt buộc viết hoặc cập nhật file unit test `*.test.ts` đi kèm trước khi hoàn tất nhiệm vụ.

## Tài liệu chi tiết
- `.agents/DESIGN.md` - hệ thống giao diện, màu sắc, typography và layout.
- `.agents/plan-summary.md` - tổng quan nghiệp vụ, 24 bảng dữ liệu, phạm vi và lộ trình.
- `.agents/docs/architecture.md` - cây thư mục chuẩn của `client/` và `server/`.
- `.agents/docs/decisions.md` - các quyết định kiến trúc & nghiệp vụ đã chốt.
- `.agents/docs/progress.md` - tiến độ hiện tại theo từng phân hệ.
- `.agents/rules/frontend.md` - quy ước Next.js 16, Feature-based, SEO, Leaflet, Socket.IO và ECharts.
- `.agents/rules/backend.md` - quy ước Express 5, Prisma `BigInt`/Tx, Guard, Socket.IO và Cron Jobs.
- `openapi.yaml` - đặc tả REST API đồng bộ giữa `client/` và `server/`.
- `CONTRIBUTING.md` - quy ước nhánh Git và tạo PR.