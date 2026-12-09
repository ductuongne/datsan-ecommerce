# Frontend Rules — DatSanVN

## 1. Cấu trúc thư mục
- Tổ chức route theo 4 nhóm: `(public)`, `(player)`, `(owner)`, `(admin)`.
- Chia component theo miền nghiệp vụ, cấm trộn lẫn:
  - `src/components/booking/` — tìm sân, chọn khung giờ `SlotPicker`, vé QR, quét QR.
  - `src/components/match/` — danh sách kèo, phòng kèo, duyệt thành viên, bảng chia tiền `SP...`.
  - `src/components/shop/` — danh mục, thẻ sản phẩm, giỏ hàng DB, checkout shop.
  - `src/components/map/` — `VenueMap` + `VenueMapClient` (Leaflet).
  - `src/components/charts/` — 7 widget ECharts cho Admin BI.
  - `src/components/ui/` — thành phần thuần UI không chứa nghiệp vụ (`Navbar`, `Button`, `Modal`, `Badge`, `Table`).
- **Không đặt logic nghiệp vụ trong UI:** Không tự tính giá cuối, phụ thu giờ cao điểm, điều kiện voucher hay kiểm tra tồn kho ở client để gửi lên làm kết quả cuối; UI chỉ hiển thị số liệu trả về từ server.
- **Format thống nhất:** Mọi hiển thị tiền VND và ngày/giờ bắt buộc dùng helper tại `src/lib/format.ts`.

## 2. Quy chuẩn giao diện (`DESIGN.md`)
- Dùng chung **1 Top Navbar**.
- **Zero-motion tuyệt đối:** Không dùng `animate-pulse`, `animate-bounce`, `transition-*` hay hiệu ứng chuyển động ngoài đổi màu `:hover` và trạng thái `disabled` khi submit form.
- **Tách màu nhận diện 2 luồng:** Emerald (`#059669`) cho Đặt sân & Kèo ghép; Orange (`#EA580C`) cho Shop B2C.
- Dùng font `Be Vietnam Pro` cho nội dung và `JetBrains Mono` cho mã đơn (`BK...`, `SH...`, `SP...`, `MT...`), số tiền VND và đồng hồ đếm ngược 10 phút.

## 3. Data Fetching & Chống bấm đúp
- Trong Server Component: đọc dữ liệu trực tiếp qua `services/` hoặc `repositories/` (chỉ `select` field cần hiển thị), **cấm** `fetch("http://localhost:3000/api/...")` vòng lại chính mình.
- Trong Client Component: chỉ gọi `/api/*` cho mutation hoặc lọc động; xử lý đủ 3 trạng thái `loading` (khung tĩnh, không animation), `error` (hiện thông báo từ server) và `empty`.
- **Chống Double Submit:** Mọi nút ghi dữ liệu (`Đặt sân`, `Tạo kèo`, `Duyệt`, `Thanh toán ví`, `Thêm vào giỏ`, `Check-in`) bắt buộc khóa `disabled={isSubmitting}` cho đến khi request xong.

## 4. Giỏ hàng DB & Thanh toán VietQR / Ví nội bộ
- Toàn bộ trạng thái giỏ hàng đọc/ghi qua `/api/shop/cart` (bảng `Cart` và `CartItem`). Chưa đăng nhập thì chuyển hướng `/login?next=<current_path>`.
- Khi checkout Shop: chỉ gửi `{ receiverName, receiverPhone, shippingAddress, voucherCode?, sourceBlogPostId? }` — không gửi mảng `items` hay `totalAmount` từ client.
- Màn hình thanh toán VietQR (`BK...`, `SH...`, `SP...`): chia 2 cột trên desktop (trái: ảnh VietQR + nút copy mã giao dịch + đếm ngược; phải: tóm tắt đơn & trạng thái chờ Webhook). Với `BookingSplit`, cho phép dùng số dư `User.walletBalance` để khấu trừ trước khi quét VietQR phần còn lại.

## 5. Leaflet & ECharts (Tắt SSR)
- Import `leaflet/dist/leaflet.css` bên trong `VenueMapClient.tsx`, không import ở root layout.
- Cấu hình lại đường dẫn icon marker mặc định của Leaflet để tránh lỗi 404; fallback tọa độ trung tâm TP.HCM nếu người dùng từ chối Geolocation; gọi `map.remove()` khi unmount.
- Nạp `VenueMapClient` và các widget ECharts qua `next/dynamic(..., { ssr: false })` kèm khung `loading` tĩnh cố định chiều cao (không `animate-pulse`).

## 6. Organic SEO & Blog Markdown
- Giữ Server Component và khai báo `generateMetadata()` (`title`, `description`, `alternates.canonical`) cho `/san/[district]/[sport]`, `/shop/[category]`, `/shop/product/[slug]`, `/blog`, `/blog/[slug]`, `/keo`.
- Duy trì `src/app/sitemap.ts`, `src/app/robots.ts` và JSON-LD (`SportsActivityLocation`, `Product`, `Article`).
- Render `BlogPost.contentMarkdown` bằng `react-markdown` + `remark-gfm`; khối CTA cuối bài lấy giá/tồn kho mới nhất từ server.