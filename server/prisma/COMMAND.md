# Các lệnh Prisma thường dùng

Chạy bằng `npx prisma <lệnh>`. Xem thêm `README.md`.

## Kiểm tra và sinh client

| Lệnh | Tác dụng |
|---|---|
| `validate` | Kiểm tra cú pháp schema |
| `format` | Căn lề, định dạng lại `schema.prisma` |
| `generate` | Sinh Prisma Client vào `src/generated/prisma` (chạy lại mỗi khi sửa schema) |

## Migration

| Lệnh | Tác dụng |
|---|---|
| `migrate dev --name ten_thay_doi` | Tạo migration mới, áp dụng vào DB dev |
| `migrate dev --create-only --name init` | Chỉ tạo file migration, chưa chạy (dùng để dán `extra.sql`) |
| `migrate status` | Xem migration nào đã áp dụng, migration nào chưa |
| `migrate deploy` | Áp dụng các migration chưa chạy (production, CI, VPS) |
| `migrate reset` | **Xoá toàn bộ DB**, chạy lại mọi migration (chỉ dùng ở dev) |
| `migrate resolve --applied <tên>` | Đánh dấu một migration là đã áp dụng (khi sửa tay DB hoặc xử lý lỗi) |
| `migrate diff --from-config-datasource --to-schema schema.prisma --script` | In SQL chênh lệch giữa DB và schema |

## Làm việc trực tiếp với DB

| Lệnh | Tác dụng |
|---|---|
| `studio` | Mở giao diện xem/sửa dữ liệu trên trình duyệt |
| `db seed` | Chạy script seed |
| `db execute --file ./file.sql` | Chạy một file SQL |
| `db pull` | Đọc DB thật rồi cập nhật ngược vào `schema.prisma` |
| `db push` | Đẩy schema thẳng vào DB, không tạo migration |
| `--version` | Xem phiên bản Prisma |

## Quy trình cho dự án này

**Lần đầu:**

```bash
npx prisma validate
npx prisma migrate dev --create-only --name init
# dán custom-constraints.sql vào migration.sql như trong README.md
npx prisma migrate dev
npx prisma generate
npx prisma db seed
```

**Mỗi lần sửa schema:**

```bash
npx prisma format
npx prisma migrate dev --name <noi dung>
npx prisma generate
```

**Triển khai lên server:**

```bash
npx prisma migrate deploy
npx prisma generate
```

**Dữ liệu seed hỏng, muốn làm lại từ đầu (dev):**

```bash
npx prisma migrate reset
npx prisma db seed
```


## Lưu ý

- **Đừng dùng `db push` cho dự án này.** Lệnh đó bỏ qua migration, nên `extra.sql` (EXCLUDE chống trùng lịch, CHECK, trigger, PostGIS) sẽ không được áp dụng.
- **Prisma 7 không tự chạy `generate` và `seed`** sau `migrate dev` hay `migrate reset`, nên phải chạy tay hai lệnh đó. Lỗi "client chưa có model X" thường do quên `generate`.
- **Prisma 7 không tự đọc `.env`.** Cần `import 'dotenv/config'` ở đầu `prisma.config.ts`, nếu không `DATABASE_URL` sẽ không có giá trị.
- **Migration đã áp dụng thì không sửa lại.** Muốn đổi gì thì tạo migration mới. Riêng migration `init` chưa chạy ở môi trường nào thì sửa thoải mái.
- **Lỗi "drift detected"** nghĩa là DB khác với lịch sử migration (thường do sửa tay DB). Ở dev thì `migrate reset`, ở production thì dùng `migrate diff` để xem khác gì rồi xử lý.