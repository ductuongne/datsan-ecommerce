# Frontend Rules — DatSanVN

## 1. Cấu trúc thư mục
- Route chia theo 4 nhóm: `(public)`, `(player)`, `(owner)`, `(admin)`.
- Component chia theo miền nghiệp vụ, **cấm trộn lẫn**:
  - `src/components/booking/`: tìm sân, chọn khung giờ, vé QR.
  - `src/components/shop/`: danh mục, thẻ sản phẩm, giỏ hàng DB, checkout shop.
  - `src/components/map/`: bản đồ Leaflet.
  - `src/components/charts/`: 7 biểu đồ ECharts cho Admin.
  - `src/components/ui/`: thành phần dùng chung, không chứa nghiệp vụ (button, modal, badge, table).
- **Hướng phụ thuộc:** các miền nghiệp vụ được import `ui/`; `ui/` **không** được import từ `booking/`, `shop/`, `map/`, `charts/`. Các miền nghiệp vụ không import chéo lẫn nhau.
- **Cấm logic nghiệp vụ trong UI:** không tự tính hoa hồng, phụ thu, điều kiện voucher, tồn kho ở client để gửi làm kết quả cuối. UI chỉ hiển thị số liệu server trả về.
- **Format thống nhất:** mọi hiển thị tiền VND và ngày/giờ dùng helper tại `src/lib/format.ts` (`formatVnd`, `formatDate`). Không viết lại code rải rác trong component.
- Ẩn/hiện menu theo role chỉ là UX, không coi đó là lớp bảo vệ. Quyền thật do `proxy.ts` và service kiểm tra.

## 2. Ranh giới Server / Client Component
- Mặc định là Server Component. Chỉ thêm `"use client"` ở component lá thực sự cần state, effect, event handler hoặc thư viện chạy trên trình duyệt.
- **Cấm** import `lib/prisma` hoặc `services/*` trong file `"use client"` (service đã có `import "server-only"`, xem `backend.md` mục 0).
- **Không truyền object Prisma thô** xuống Client Component. `Decimal`, `Date`, `BigInt` không serialize được. Map sang DTO thuần (`number`, `string`, ISO string) trước khi truyền.
- Chỉ `select` đúng các field cần hiển thị. Không truyền field nhạy cảm (`passwordHash`, `qrSecret`...) xuống client.

## 3. Data Fetching & Chống lỗi đồng bộ
- **Server Component:** đọc dữ liệu trực tiếp qua service/Prisma. **Cấm** `fetch("http://localhost:3000/api/...")` vòng lại chính mình.
- **Client Component:** chỉ gọi `/api/*` cho thao tác ghi (mutation) hoặc lọc động.
- **Mutation chỉ qua `/api/*`.** Không dùng Server Actions trong dự án này.
- Client Component luôn xử lý đủ 3 trạng thái: `loading`, `error` (hiển thị message từ server), `empty`.
- Route Server Component quan trọng phải có `loading.tsx` và `error.tsx` ở cấp nhóm route.
- **Chống bấm đúp:** mọi nút tạo giao dịch (`Đặt sân`, `Thanh toán`, `Thêm vào giỏ`, `Áp mã`, `Xác nhận Check-in`) phải `disabled={isSubmitting}` cho đến khi request hoàn tất. Đây chỉ là lớp UX; chống trùng thật nằm ở server (idempotency, transaction).
- **Xử lý mã lỗi chuẩn:**
  - `400`: lỗi input. Hiển thị message theo từng field từ `error.details`.
  - `401`: chuyển sang `/login?next=<current_path>`.
  - `403`: hiển thị trang/thông báo không đủ quyền.
  - `409`: thông báo xung đột (ví dụ khung giờ đã bị giữ) và tải lại dữ liệu liên quan.
  - `429`: thông báo thao tác quá nhanh, thử lại sau.
  - `500`: 

## 4. Validation ở client
- Được tái dùng Zod schema từ `src/lib/validations/` để báo lỗi form tức thì.
- Server luôn validate lại và là nơi quyết định cuối cùng.

## 5. Đặt sân & Giữ chỗ 15 phút
- Đồng hồ đếm ngược dùng `holdExpiresAt` do server trả về. **Không** tự cộng ở client.
- Khi hết giờ: hiển thị thông báo, vô hiệu hóa nút thanh toán, tải lại danh sách slot.
- Giá, phụ thu, tổng tiền hiển thị lấy từ response của server, không tự tính lại.

## 6. Giỏ hàng Shop B2C (Lưu DB — Single Source of Truth)
- Toàn bộ trạng thái giỏ hàng đọc/ghi qua API `/api/shop/cart` (bảng `Cart` và `CartItem`). Không lưu giỏ hàng ở `localStorage`.
- Khách chưa đăng nhập bấm "Thêm vào giỏ": chuyển sang `/login?next=<current_path>`.
- **Chống open redirect:** tham số `next` chỉ được chấp nhận khi là đường dẫn nội bộ: bắt đầu bằng `/`, không bắt đầu bằng `//` hoặc `/\`, không chứa `://`. Sai thì fallback về `/`.
- Khi Checkout Shop: chỉ gửi `{ receiverName, receiverPhone, shippingAddress, voucherCode?, sourceBlogPostId? }`. **Không** gửi mảng `items` hay `totalAmount`. Server tự đọc từ `CartItem` trong DB.
- Sau khi tạo `ShopOrder` thành công: gọi `router.refresh()` hoặc làm mới badge số lượng giỏ hàng ngay lập tức.

## 7. Leaflet & ECharts (Bắt buộc tắt SSR)
- `next/dynamic(..., { ssr: false })` **chỉ được gọi bên trong file có `"use client"`**. Tạo wrapper riêng (ví dụ `VenueMapClient.tsx`, `RevenueChartClient.tsx`); Server Component page chỉ import wrapper đó.
- Import `leaflet/dist/leaflet.css` bên trong client component bản đồ, không import ở root layout.
- Cấu hình lại đường dẫn icon marker mặc định của Leaflet (icon nằm ở `public/`) để không lỗi 404 ảnh.
- Tọa độ fallback là trung tâm TP.HCM nếu người dùng từ chối Geolocation.
- Dọn instance khi unmount: `map.remove()` cho Leaflet, `chart.dispose()` cho ECharts. Gỡ listener `resize`.
- Luôn kèm khung `loading` có chiều cao cố định để tránh giật layout (CLS).

## 8. Organic SEO & Blog Markdown
- Giữ Server Component và khai báo `generateMetadata()` đầy đủ (`title`, `description`, `alternates.canonical`) cho `/san/[district]/[sport]`, `/shop/[category]`, `/shop/product/[slug]`, `/blog`, `/blog/[slug]`.
- Duy trì `src/app/sitemap.ts`, `src/app/robots.ts` và JSON-LD (`SportsActivityLocation`, `Product`, `Article`).
- Mỗi trang đúng **một** `<h1>`. Thứ tự heading không nhảy cấp.
- Ảnh dùng `next/image` với `width/height` hoặc `fill`, luôn có `alt` mô tả.
- Render `BlogPost.contentMarkdown` bằng `react-markdown` + `remark-gfm`. Khối CTA cuối bài (cụm sân theo `relatedDistrict`, sản phẩm theo `relatedProductIds`) lấy giá/tồn kho trực tiếp từ DB.

## 9. Bảo mật phía hiển thị (XSS)
- Nội dung Markdown được sanitize khi lưu (xem `backend.md` mục 3). Ở phía render vẫn **cấm** `rehype-raw` và `dangerouslySetInnerHTML` với Markdown hoặc nội dung người dùng nhập.
- Ngoại lệ duy nhất cho `dangerouslySetInnerHTML` là thẻ JSON-LD, và phải escape: `JSON.stringify(data).replace(/</g, "\\u003c")`.
- Link ngoài trong Markdown dùng `rel="noopener noreferrer"`.
- Không đưa secret hay biến môi trường không có tiền tố `NEXT_PUBLIC_` vào code client.
