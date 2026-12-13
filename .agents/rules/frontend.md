# Frontend Rules - DatSanVN (`client/`)

## 1. Cấu trúc Feature-based & Route Groups
- `client/src/app/` chỉ chứa routing, layout, `generateMetadata()`, `sitemap.ts`, `robots.ts`, `not-found.tsx`, `error.tsx`. Tổ chức theo 4 nhóm: `(public)`, `(user)` (`/tai-khoan/*`), `(partner)` (`/partner/*`), `(admin)` (`/admin/*`).
- Đặt toàn bộ UI nghiệp vụ, API service, hook và Zod schema trong 7 module của `client/src/features/`: `booking-o2o`, `match-payment`, `marketplace`, `engage-promo`, `ai-assistant`, `identity`, `seo-analytics`.
- `client/src/components/ui/` chỉ chứa component thuần UI (`Button`, `Input`, `Modal`, `Badge`, `Table`, `Skeleton`), cấm nhúng logic nghiệp vụ.

## 2. Giao tiếp API, Realtime, State & Format
- Mọi request tới `server/` đi qua `apiFetch` trong `client/src/lib/api.ts` (gắn `credentials: "include"`, proxy qua `/api/v1` ở client và dùng `API_INTERNAL_URL` + chuyển tiếp Cookie khi SSR); cấm gọi `fetch` trần rải rác.
- Data fetching phía client dùng TanStack Query (`query-provider.tsx`); luôn xử lý đủ 3 trạng thái `loading`, `error` (hiển thị message từ server) và `empty`.
- **Realtime:** Dùng singleton `getSocket()` (`client/src/lib/socket.ts`, `withCredentials: true`) cho Chat trực tiếp và nhận sự kiện thanh toán VietQR/ghép kèo realtime, kết hợp fallback polling qua `usePaymentPolling` khi mất kết nối socket.
- Không tự tính giá sân theo khung giờ (`OFF_PEAK` / `STANDARD` / `PEAK_HOUR`), giảm giá `Voucher`, phí ship hay tồn kho trên UI; chỉ hiển thị số liệu server trả về.
- Format toàn bộ tiền VND (chuỗi `BigInt`), ngày giờ và `TimeSlotCategory` qua `client/src/lib/format.ts`.
- Khóa `disabled={isSubmitting}` trên mọi nút ghi giao dịch (`Đặt sân`, `Tạo kèo`, `Nhận kèo`, `Thanh toán`, `Thêm vào giỏ`, `Check-in`) để chống bấm đúp.
- Mọi bộ lọc/dropdown địa điểm dùng `VIETNAM_PROVINCES` tại `client/src/lib/geo.ts` (khớp `server/src/common/constants/locations.ts`).

## 3. Giỏ hàng DB, Checkout & Thanh toán VietQR
- Đồng bộ giỏ hàng qua API `Cart` (`items` JSON: `{ productId, venueId?, type: "SALE" | "RENTAL", quantity, rentalSlots? }`). Chưa đăng nhập thì chuyển hướng `/login?next=<current_path>`.
- **Mỗi lần checkout chỉ tạo 1 `Order` cho 1 `Shop`:** `/shop/cart` gom `Cart.items` theo từng `Shop`; `/shop/checkout` thanh toán từng nhóm `Shop` một (`DELIVERY` hoặc `PICKUP_AT_VENUE`).
- Tại `/tai-khoan/bookings/[code]/dich-vu`, hỗ trợ tạo đơn kênh `VENUE_PAGE` gắn `bookingId` và thanh toán gộp chung 1 mã VietQR với `Booking` nếu đơn sân chưa `PAID`.
- Màn hình thanh toán (`Booking`, `Order`, `SplitPaymentShare`) và nạp ví (`WALLET_TOPUP`) dùng `VietQrBox` kết hợp Socket.IO + `usePaymentPolling`. Với `SplitPaymentShare`, cho phép khấu trừ `User.walletBalance` trước khi quét VietQR phần còn lại.

## 4. Giao diện (`DESIGN.md`), Bản đồ Leaflet + GPS, ECharts & SEO
- `client/src/app/theme.css` sinh tự động từ `DESIGN.md` (UTF-8 không BOM) - cấm sửa tay.
- **Zero-motion tuyệt đối:** Cấm dùng `animate-pulse`, `animate-bounce`, `transition-*` hay hiệu ứng chuyển động ngoài đổi màu `:hover` và trạng thái `disabled`; `Skeleton` chỉ là khối nền tĩnh.
- Dùng `TopNavbar` + `Footer` + `AiAssistantWidget` cho `(public)`; dùng `RoleSidebar` cho `(user)`, `(partner)`, `(admin)`. Font `Be Vietnam Pro` cho nội dung và `JetBrains Mono` cho mã giao dịch (`bookingCode`, `orderCode`, `inviteCode`), số tiền VND và đồng hồ giữ chỗ 10 phút (`useSlotHoldCountdown`).
- **Bản đồ tìm sân `/san` (Split-View + GPS, tham khảo `sanbong.vn/ban-do`):**
  - Bọc `VenueMap` bằng `next/dynamic(..., { ssr: false })`, import `'leaflet/dist/leaflet.css'` bên trong component, dùng trực tiếp thư viện `leaflet` (không cài `react-leaflet`), dùng tile `MAP_TILE_URL` (Carto Voyager/OSM) và gọi `map.remove()` khi unmount.
  - Bố cục 2 cột trên desktop (40% danh sách sân bên trái, 60% bản đồ bên phải; có nút chuyển Danh sách/Bản đồ trên mobile), đồng bộ 2 chiều khi chọn thẻ sân (`map.flyTo`) và chọn marker, có nút "Tìm trong khu vực này" khi lắng nghe `moveend`.
  - Nút **"Tìm sân gần tôi"** bật GPS đa tầng (`watchPosition` độ chính xác cao -> fallback `getCurrentPosition` -> fallback tâm tỉnh/thành hoặc `VIETNAM_DEFAULT_CENTER`), vẽ vòng tròn bán kính `L.circle` và gửi `SEARCH_VENUE` kèm tọa độ vào `TrafficEventLog`.
  - Màn hình Partner tạo sân (`/partner/venues`) dùng `VenuePinPicker` + Nominatim reverse geocoding (`Accept-Language: vi`, debounce 800ms) để ghim tọa độ chính xác.
- **Dashboard BI (`/admin/dashboard`):** Dùng Apache ECharts (`ssr: false`) với `client/public/geo/vietnam.geojson` (phải đầy đủ quần đảo Hoàng Sa & Trường Sa) cho bản đồ mật độ đặt sân theo khu vực.
- **SEO:** Khai báo `generateMetadata()` (`title`, `description`, `alternates.canonical`) và JSON-LD (`client/src/lib/seo.ts`: `SportsActivityLocation`, `Product`, `Article`) cho `/san/khu-vuc/[district]/[sport]`, `/san/[slug]`, `/cua-hang/[slug]`, `/shop/[category]`, `/shop/product/[slug]`, `/blog`, `/blog/[slug]`. Chặn slug trùng route tĩnh (`cart`, `checkout`, `product`).