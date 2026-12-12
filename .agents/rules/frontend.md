# Frontend Rules — DatSanVN (`client/`)

## 1. Cấu trúc Feature-based & Route Groups
- `client/src/app/` chỉ chứa routing, layout, `generateMetadata()`, `sitemap.ts`, `robots.ts`, `not-found.tsx`, `error.tsx`. Tổ chức theo 4 nhóm: `(public)`, `(user)` (`/tai-khoan/*`), `(partner)` (`/partner/*`), `(admin)` (`/admin/*`).
- Đặt toàn bộ UI nghiệp vụ, API service, hook và Zod schema trong 7 module của `client/src/features/`: `booking-o2o`, `match-payment`, `marketplace`, `engage-promo`, `ai-assistant`, `identity`, `seo-analytics`.
- `client/src/components/ui/` chỉ chứa component thuần UI (`Button`, `Input`, `Modal`, `Badge`, `Table`, `Skeleton`), cấm nhúng logic nghiệp vụ.

## 2. Giao tiếp API, State & Format
- Mọi request tới `server/` đi qua `client/src/lib/api.ts` (gắn `credentials: "include"`, chuyển tiếp Cookie SSR, chuẩn hóa lỗi); cấm gọi `fetch` trần rải rác.
- Data fetching phía client dùng TanStack Query (`query-provider.tsx`) và hook polling (`usePaymentPolling`, `useChatPolling`); luôn xử lý đủ 3 trạng thái `loading`, `error` (hiển thị message từ server) và `empty`.
- Không tự tính giá sân theo khung giờ (`OFF_PEAK` / `STANDARD` / `PEAK_HOUR`), giảm giá `Voucher`, phí ship hay tồn kho trên UI; chỉ hiển thị số liệu server trả về.
- Format toàn bộ tiền VND (chuỗi `BigInt`), ngày giờ và `TimeSlotCategory` qua `client/src/lib/format.ts`.
- Khóa `disabled={isSubmitting}` trên mọi nút ghi giao dịch (`Đặt sân`, `Tạo kèo`, `Nhận kèo`, `Thanh toán`, `Thêm vào giỏ`, `Check-in`) để chống bấm đúp.
- Mọi bộ lọc/dropdown `district` dùng danh sách hằng số cố định tại `client/src/lib/geo.ts` (khớp `server`), cấm nhập text tự do.

## 3. Giỏ hàng DB, Checkout & Thanh toán VietQR
- Đồng bộ giỏ hàng qua API `Cart` (`items` JSON: `{ productId, venueId?, type: "SALE" | "RENTAL", quantity, rentalSlots? }`). Chưa đăng nhập thì chuyển hướng `/login?next=<current_path>`.
- **Mỗi lần checkout chỉ tạo 1 `Order` cho 1 `Shop`:** `/shop/cart` gom `Cart.items` theo từng `Shop`; `/shop/checkout` thanh toán từng nhóm `Shop` một (`DELIVERY` hoặc `PICKUP_AT_VENUE`).
- Tại `/tai-khoan/bookings/[code]/dich-vu`, hỗ trợ tạo đơn kênh `VENUE_PAGE` gắn `bookingId` và thanh toán gộp chung 1 mã VietQR với `Booking` nếu đơn sân chưa `PAID`.
- Màn hình thanh toán (`Booking`, `Order`, `SplitPaymentShare`) và nạp ví (`WALLET_TOPUP`) dùng `VietQrBox` + `usePaymentPolling`. Với `SplitPaymentShare`, cho phép khấu trừ `User.walletBalance` trước khi quét VietQR phần còn lại.

## 4. Giao diện (`DESIGN.md`), Leaflet, ECharts & SEO
- `client/src/app/theme.css` sinh tự động từ `DESIGN.md` — cấm sửa tay.
- **Zero-motion tuyệt đối:** Cấm dùng `animate-pulse`, `animate-bounce`, `transition-*` hay hiệu ứng chuyển động ngoài đổi màu `:hover` và trạng thái `disabled`; `Skeleton` chỉ là khối nền tĩnh.
- Dùng `TopNavbar` + `Footer` + `AiAssistantWidget` cho `(public)`; dùng `RoleSidebar` cho `(user)`, `(partner)`, `(admin)`. Font `Be Vietnam Pro` cho nội dung và `JetBrains Mono` cho mã giao dịch (`bookingCode`, `orderCode`, `inviteCode`), số tiền VND và đồng hồ giữ chỗ 10 phút (`useSlotHoldCountdown`).
- Import `leaflet/dist/leaflet.css` bên trong `VenueMap` và `DistrictChoroplethMap`, sửa đường dẫn icon marker mặc định tránh 404, khóa phạm vi trong địa giới TP.HCM (`/geo/hcmc-districts.geojson`), fallback tâm TP.HCM nếu từ chối Geolocation và gọi `map.remove()` khi unmount.
- Khai báo `generateMetadata()` (`title`, `description`, `alternates.canonical`) và JSON-LD (`client/src/lib/seo.ts`: `SportsActivityLocation`, `Product`, `Article`) cho `/san/[district]/[sport]`, `/san/[slug]`, `/shop/[category]`, `/shop/product/[slug]`, `/blog`, `/blog/[slug]`. Chặn slug trùng route tĩnh (`cart`, `checkout`, `product`).