# Quy ước Git 

Sử dụng tiếng Anh.

## 1. Nhánh
- `main` (default): Bản ổn định để deploy/demo. Nhánh tích hợp chung, Chỉ nhận PR từ nhánh phụ. **Cấm push trực tiếp.**
- Nhánh phụ (chữ thường, không dấu, nối bằng `-`):
  - `feature/<ten>`, `fix/<ten>`, `refactor/<ten>`, `docs/<ten>` → tách từ `main`, merge vào `main`.
  - `hotfix/<ten>` → tách từ `main`, merge vào `main`.

## 2. Commit 
- Cú pháp: `<type>(<scope>): <mô tả viết thường, dưới 72 ký tự>`
- `type`: `feat`, `fix`, `refactor`, `style`, `docs`, `perf`, `test`, `chore`.
- `scope` (tùy chọn): `auth`, `venue`, `booking`, `shop`, `webhook`, `blog`, `bi`, `prisma`, `seo`, `ui`.
- Ví dụ: `feat(booking): add 10-minute slot lock transaction`, `fix(shop): validate stock before checkout`.
- Mỗi commit không làm quá nhiều việc; không message mơ hồ (`update`, `fix bug`, `done`, `fix all`, `fix big bug`...).

## 3. Quy trình làm việc
1. Đồng bộ nhánh `main`: `git checkout main && git pull origin main`
2. Tạo nhánh mới: `git checkout -b feature/ten-tinh-nang`
3. Code, commit nhỏ và thường xuyên.
4. Kiểm tra cục bộ trước khi push: `npx tsc --noEmit`, `npm run lint` và `npm test` (tại `server/`).
5. Push nhánh (`git push -u origin <tên-nhánh>`) và mở Pull Request vào `main`.
6. Chờ thành viên còn lại review & approve → merge vào `main`;
7. Nếu PR có sửa `prisma/schema.prisma`, báo đồng đội chạy `npx prisma migrate dev` và `npx prisma generate` sau khi pull.

- **KHÔNG merge/pull ngược từ `nhánh phụ` vô `main` rồi push.**
- **KHÔNG push thẳng lên `main`trừ thay đổi quá nhỏ**

## 4. Xử lý Conflict
1. Kéo `main` mới nhất rồi merge vào nhánh đang làm (`git merge main`). 
2. Sửa conflict cẩn thận, đảm bảo không còn `<<<<<<<`, `=======`, `>>>>>>>`.
3. Chạy lại `npx tsc --noEmit`, `npm run lint` và kiểm tra trên `npm run dev` trước khi push.