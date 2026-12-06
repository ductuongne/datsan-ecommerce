# AGENTS.md — DatSanVN

Sàn đặt sân thể thao + cửa hàng dụng cụ với 3 vai trò: `PLAYER`, `OWNER`, `ADMIN`.
Ngôn ngữ: giao tiếp với người dùng bằng tiếng Việt; code, tên biến, comment - commit message bằng tiếng Anh.

## Lệnh
- Chỉ dùng `npm run dev` khi cần chạy cục bộ. Không `npm run build` và `npm run start`.
- Sau khi xong nhiệm vụ, bắt buộc chạy `npx tsc --noEmit` và `npm run lint`.
- Prisma: `npx prisma generate` được chạy tự do; `npx prisma migrate dev` phải hỏi trước vì thay đổi database thật.
- Cài dependency mới (`npm install <tên>`) cần hỏi trước, nêu rõ lý do.

## Stack
Next.js 16 (App Router, `src/`), TypeScript, Tailwind, Prisma, Leaflet, ECharts. Alias `@/*` → `./src/*`.
Không bật React Compiler, Cache Components, agent feedback.

## Dữ liệu
- Prisma Client dùng một instance chung tại `src/lib/prisma.ts`, không gọi `new PrismaClient()` ở nơi khác.
- Trước khi viết schema hoặc cấu hình Prisma, kiểm tra phiên bản `prisma` trong `package.json` và làm theo tài liệu đúng phiên bản đó.

## Không được làm
- Đổi tên bảng/cột cốt lõi hoặc cấu trúc thư mục lớn khi chưa được đồng ý.
- Hardcode secret, key, URL kết nối vào code; không sửa hoặc commit `.env*`, `.next/`.
- Lừa dối, lách luật: không làm giả kết quả, không giấu lỗi, không tìm đường vòng để né quy tắc.

## Quy trình
- Thay đổi lớn: nêu kế hoạch gồm danh sách file sẽ tạo/sửa, chờ xác nhận rồi mới làm.
- Việc nhỏ: làm luôn, cuối cùng nêu ngắn gọn đã sửa những gì.
- Sau mỗi nhiệm vụ lớn: ghi tóm tắt ngắn vào `.agents/docs/progress.md` (đã làm, chưa xong, việc kế tiếp). Quyết định kỹ thuật quan trọng ghi vào `.agents/docs/decisions.md`.
- Không chắc về nghiệp vụ thì hỏi lại, đừng tự suy diễn.

## Tham chiếu trước khi code
- Thiết kế, code giao diện: đọc `.agents/DESIGN.md`
- Nghiệp vụ phía client, component, SEO, route `(public|player|owner|admin)`: đọc `.agents/rules/frontend.md`.
- API, service, Prisma, auth, webhook, QR: đọc `.agents/rules/backend.md`.
- Việc đụng cả hai phía hoặc chưa rõ nghiệp vụ: đọc thêm `.agents/plan-summary.md`.
