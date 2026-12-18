# Kế hoạch Triển khai Frontend DatSanVN (`client/`) - 6 Phase Thống Nhất

Tài liệu này là kế hoạch chuẩn hóa để triển khai trọn bộ giao diện `client/` (Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, TanStack Query, Leaflet, Apache ECharts, Socket.IO Client) theo **1 luồng thống nhất**, có **cổng duyệt giao diện Base & chốt bố cục ngay cuối Phase 0** trước khi nối API nghiệp vụ ở các phase tiếp theo.

---

## 1. Tổng quan Lộ trình 6 Phase

| Phase | Trọng tâm (`client/src/`) | Phạm vi chính | Cổng bàn giao (Checkpoint) |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Nền tảng, Types, UI Primitives & **Giao diện Base duyệt bố cục** | `lib/*`, `proxy.ts`, `types/*`, `public/geo/vietnam.geojson`, `components/ui/*`, `components/layout/*`, 6 màn hình khung đại diện + `/ui-preview` (dev) | Chạy được toàn bộ 4 nhóm layout bằng dữ liệu tĩnh để **duyệt & khóa bố cục sớm**; `tsc` & `lint` 0 lỗi |
| **Phase 1** | Xác thực, Hồ sơ, Ví nội bộ & Khuyến mãi cá nhân | `features/identity/`, một phần `features/engage-promo/` & `features/match-payment/` (`VietQrBox` nạp ví) | Đăng ký OTP kèm `?ref=`, đăng nhập cookie `HttpOnly` + tự refresh 401, hồ sơ, sổ địa chỉ, nạp ví VietQR (`NAPVI...`), ví voucher, referral |
| **Phase 2** | Đặt sân O2O, Ghép kèo N người & Thanh toán VietQR/Ví | `features/booking-o2o/`, `features/match-payment/` | `/san` (Split-View Leaflet + GPS), `/san/[slug]` (giữ chỗ 10p), `/keo/*` (ghép đủ `targetSlots` -> gắn sân -> gia hạn 2h / Host trả bù), `/tai-khoan/bookings/*`, `VietQrPaymentModal` |
| **Phase 3** | Sàn TMĐT, Dịch vụ tại sân, Đánh giá, Chat & Trợ lý AI | `features/marketplace/`, `features/engage-promo/`, `features/ai-assistant/` | `/shop/*`, `/cua-hang/[slug]`, giỏ hàng Guest/User (`x-session-id` + merge), đặt đồ tại sân thanh toán gộp (`GOPB...`), `/tai-khoan/{orders,messages}`, đánh giá, `AiAssistantWidget` |
| **Phase 4** | Portal Partner (Quản lý Sân, Cửa hàng & CSKH) | `(partner)/partner/*` | Dashboard Partner, CRUD cụm sân (`VenuePinPicker` + Nominatim), sân con & `pricingRules`, quét/nhập QR check-in HMAC, quản lý Shop/Product/VenueProduct, xử lý đơn, voucher, phản hồi review, chat |
| **Phase 5** | Portal Admin BI, Public SEO & Nghiệm thu tổng thể | `features/seo-analytics/`, `(admin)/admin/*`, `(public)/blog/*`, `/san/khu-vuc/[district]/[sport]` | Dashboard BI 7 biểu đồ ECharts + bản đồ nhiệt Việt Nam, quản trị toàn sàn, `SecurityAuditLog`, Blog SEO, JSON-LD, `sitemap.ts` động, đủ 9 sự kiện tracking, dọn sạch route dev tạm |

---

## 2. Kết quả Rà soát Hiện trạng & Điểm Lệch Cần Hiệu Chỉnh

Qua đối chiếu trực tiếp giữa `client/`, `server/src/modules/**` (đã hoàn thiện đủ 8 cụm module backend), `openapi.yaml` và `.agents/`, các điểm lệch sau phải được xử lý đúng ngay từ đầu:

1. **Sai đường dẫn API Tracking trong `client/src/lib/tracking.ts`:**
   - Hiện tại `tracking.ts` đang gọi `POST /seo-analytics/events` dẫn tới lỗi `404` ngầm (bị khối `catch` bỏ qua). Đường dẫn thực tế trên `server/` và `openapi.yaml` là **`POST /seo-analytics/analytics/events`**.
   - Đồng thời `sessionId` và bộ `utmSource`, `utmMedium`, `utmCampaign` đang lưu trên biến RAM, cần chuyển sang `sessionStorage` để không mất attribution khi tải lại trang trước lúc đặt sân/mua hàng.
2. **Cơ chế `client/src/proxy.ts` và tự động làm mới phiên `401` trong `client/src/lib/api.ts`:**
   - **Vấn đề duyệt bố cục Phase 0:** `proxy.ts` hiện chặn mọi request không có cookie `access_token` vào `/tai-khoan/*`, `/partner/*`, `/admin/*` và chuyển hướng sang `/login`. Ở Phase 0 (khi chưa ghép Auth), cần hỗ trợ cờ môi trường chỉ hiệu lực lúc `NODE_ENV === 'development'` (`NEXT_PUBLIC_DEV_BYPASS_PROXY=true`) để mở duyệt trực tiếp cả 4 layout, và tắt cờ này ngay khi bắt đầu Phase 1.
   - **Vấn đề hết hạn `access_token` (15 phút):** Khi `access_token` hết hạn nhưng cookie `refresh_token` (7 ngày) vẫn còn, `proxy.ts` không được đá người dùng về `/login` ngay mà cần cho phép request đi tiếp nếu còn `refresh_token`, kết hợp bổ sung cơ chế **single-flight auto-refresh** (`POST /identity/auth/refresh` rồi retry 1 lần khi nhận `401`) bên trong `client/src/lib/api.ts` ở Phase 1.
3. **Đồng bộ DTO `types/{shop,promo,analytics}.ts` từ cả `openapi.yaml` và `server/`:**
   - Trong `openapi.yaml`, toàn bộ schema Request đã đầy đủ nhưng phần lớn Response của 4 module `marketplace`, `engage-promo`, `ai`, `seo-analytics` đang khai báo kiểu tổng quát `GenericData`. Do đó khi viết `shop.ts`, `promo.ts`, `analytics.ts` (và DTO cho `ai-assistant`) ở Phase 0, bắt buộc đối chiếu trực tiếp kiểu trả về từ `server/src/modules/**` và `server/prisma/schema.prisma`, đảm bảo mọi trường tiền tệ `BigInt` và `Message.id` đều khai báo kiểu `string`.
4. **Dữ liệu bản đồ `client/public/geo/`:**
   - Hiện `vietnam.geojson` và `hcmc-districts.geojson` đều là file khung rỗng `features: []` (56 bytes). Cần nạp dữ liệu ranh giới Việt Nam chuẩn (đầy đủ 63 tỉnh/thành cùng 2 quần đảo **Hoàng Sa** và **Trường Sa**) vào `client/public/geo/vietnam.geojson` và xóa file thừa `hcmc-districts.geojson` (tàn dư trước `ADR-04`).
5. **Khớp chuẩn tham số Route `[code]` trên Frontend với `:id` trên Backend:**
   - Route giao diện dùng `/tai-khoan/bookings/[code]` và `/tai-khoan/orders/[code]`, trong khi API chi tiết ở backend là `GET /booking-o2o/bookings/:id` và `GET /marketplace/orders/:orderId` (nhận ID số nguyên dương).
   - Quy ước xử lý thống nhất: hỗ trợ nhận ID số hoặc tra cứu ánh xạ `bookingCode`/`orderCode` từ danh sách phân trang `/bookings/mine` & `/orders` (kết hợp cache TanStack Query) để gọi đúng `:id` số nguyên, tránh lỗi `400 ValidationError`.
6. **Phương thức thanh toán thực tế của Hệ thống (`PaymentProvider`):**
   - Backend chỉ hỗ trợ 2 phương thức thanh toán xác thực là **`INTERNAL_WALLET`** (`POST /match-payment/payments/wallet`) và **`VIETQR`** (`POST /match-payment/payments/vietqr`), không có provider `COD` trong schema thanh toán. Khi đặt đơn hàng TMĐT/thuê đồ tại sân, hệ thống tạo `Order` (`paymentStatus: PENDING`) rồi mở bước thanh toán ngay qua Ví nội bộ hoặc quét VietQR (hỗ trợ cả thanh toán đơn lẻ `ORD...` và thanh toán gộp với tiền sân `GOPB<bookingId>O<orderId>`).
7. **Tuân thủ quy tắc lệnh trong `AGENTS.md`:**
   - Cài đặt package mới (`socket.io-client`) phải hỏi xác nhận người dùng trước khi chạy `npm install`.
   - Sau mỗi Phase/nhiệm vụ sửa `client/`, bắt buộc chạy `npx tsc --noEmit` và `npm run lint` đạt 0 lỗi. **Không** tự ý chạy `npm run build` hoặc `npm run start` trừ khi người dùng yêu cầu trực tiếp tại cổng nghiệm thu cuối.

---

## 3. Nguyên tắc Thiết kế & Kỹ thuật Bất biến (Áp dụng mọi Phase)

- **Zero-Motion & Flat Layering (`DESIGN.md`):**
  - Chỉ hỗ trợ **Light mode**. Cấm tuyệt đối `animate-*`, `transition-*`, hiệu ứng trượt/nảy/nhấp nháy (`Skeleton` chỉ là khối nền tĩnh `bg-surface-muted`).
  - Cấm dùng đường kẻ phân cách (`<hr>`, divider) và cấm bọc viền thẻ tràn lan. Phân tách khối bằng khoảng cách (`8px`, `16px`, `24px`) và độ chênh nền (`background` `#F1F5F9` -> `surface` `#FFFFFF` -> `surface-subtle` `#F8FAFC` -> `surface-muted` `#E2E8F0`).
  - Viền `outline` (`#64748B`) **chỉ** áp dụng cho `Input`/`Select`/`Textarea` và ô `slot-available`.
  - Đổ bóng **chỉ** áp dụng bóng nhẹ cho `TopNavbar` và bóng lớn kèm backdrop tối `40%` cho lớp phủ (`Modal`, `ConfirmDialog`, Dropdown, Drawer).
  - Cấm dùng emoji và cấm dùng dấu gạch ngang dài (em dash) trong chuỗi văn bản giao diện; dùng icon `lucide-react` nét đơn `strokeWidth={1.75}` (`16px` trong nút/bảng/badge, `20px` trên navbar/tiêu đề thẻ).
- **Hai nhánh màu thương hiệu tách biệt:**
  - `booking` (`#047857` / hover `#065F46` / soft `#ECFDF5`): Đặt sân, ghép kèo, xác nhận hợp lệ, trạng thái thành công.
  - `shop` (`#C2410C` / hover `#9A3412` / soft `#FFF7ED`): Mua sắm, thuê dụng cụ, giỏ hàng, điểm nhấn thương mại.
- **Typography & Hiển thị Số liệu:**
  - Nội dung dùng `Be Vietnam Pro`; ô nhập liệu tối thiểu `16px` (`text-body`); vùng chạm tương tác tối thiểu `44px` (`48px` cho CTA chính trên mobile).
  - Bắt buộc dùng font **`JetBrains Mono` kèm `tabular-nums`** cho: mọi số tiền VND, mã giao dịch (`bookingCode`, `orderCode`, `inviteCode`, mã giới thiệu `DSV-...`, nội dung chuyển khoản VietQR) và đồng hồ đếm ngược giữ chỗ 10 phút.
  - Luôn đặt `micro-text` dưới các nút hành động chính, ô nhập liệu, thẻ giá và biểu đồ để giải thích ngữ cảnh/đơn vị.
- **An toàn Nghiệp vụ & Trạng thái Giao diện:**
  - Không tự tính giá sân theo ca (`OFF_PEAK` / `STANDARD` / `PEAK_HOUR`), tiền giảm voucher, phí vận chuyển hay tồn kho ở client; mọi con số hiển thị từ response của `server/`.
  - Mọi màn hình truy vấn dữ liệu phải xử lý đủ 3 trạng thái: `loading` (`Skeleton` tĩnh), `error` (hiển thị message lỗi từ `ApiClientError` kèm 1 nút thử lại) và `empty` (`EmptyState` nêu rõ lý do kèm 1 nút hành động).
  - Mọi nút ghi giao dịch bắt buộc khóa `disabled={isSubmitting}` và đổi nhãn trạng thái (độ mờ `60%`) khi đang gửi request.

---

## 4. Chi tiết Triển khai Từng Phase

### Phase 0: Nền tảng, Types, UI Primitives & Giao diện Base (Chốt bố cục)

#### Mục tiêu
Hoàn thiện toàn bộ lớp hạ tầng `lib/` + `types/`, bộ UI Primitives chuẩn `DESIGN.md`, 4 khung Layout theo vai trò và 6 màn hình khung đại diện (dữ liệu mẫu tĩnh, chưa gọi API nghiệp vụ) để duyệt trực quan bố cục Desktop/Mobile trước khi ghép logic.

#### Danh sách file tạo mới / cập nhật
- **Hạ tầng & Types:**
  - `client/package.json` (cài `socket.io-client` sau khi xác nhận với người dùng).
  - Tạo mới `client/src/lib/socket.ts`.
  - Cập nhật `client/src/lib/format.ts`, `client/src/lib/tracking.ts`, `client/src/proxy.ts`.
  - Cập nhật `client/public/geo/vietnam.geojson` (63 tỉnh/thành + Hoàng Sa & Trường Sa) và xóa `client/public/geo/hcmc-districts.geojson`.
  - Hoàn thiện `client/src/types/shop.ts`, `client/src/types/promo.ts`, `client/src/types/analytics.ts` và rà soát `auth.ts`, `booking.ts`, `match.ts`.
- **UI Primitives (`client/src/components/ui/`):**
  - `button.tsx`, `input.tsx`, `select.tsx`, `textarea.tsx`, `modal.tsx`, `confirm-dialog.tsx`, `badge.tsx`, `chip.tsx`, `table.tsx`, `tabs.tsx`, `pagination.tsx`, `skeleton.tsx`, `empty-state.tsx`, `index.ts`.
- **Khung 4 Layout (`client/src/components/layout/` & `client/src/app/`):**
  - `top-navbar.tsx`, `footer.tsx`, `role-sidebar.tsx`, `mobile-sidebar-drawer.tsx`.
  - Cập nhật `app/(public)/layout.tsx`, `app/(user)/tai-khoan/layout.tsx`, `app/(partner)/partner/layout.tsx`, `app/(admin)/admin/layout.tsx`.
- **Giao diện Base duyệt bố cục (dữ liệu tĩnh đặt gọn, tách biệt để dễ thay bằng hook ở Phase 1-5):**
  - `app/(public)/page.tsx` (Trang chủ tổng hợp O2O + Kèo + Shop + Blog).
  - `app/(public)/san/page.tsx` (Khung Split-View 40% danh sách thẻ sân / 60% khung bản đồ + thanh lọc + nút chuyển chế độ Mobile).
  - `app/(public)/shop/page.tsx` (Thanh lọc danh mục/giá + lưới thẻ sản phẩm mua/thuê theo nhánh màu `shop`).
  - `app/(user)/tai-khoan/page.tsx` (Khung `RoleSidebar` User + thẻ số dư ví + form hồ sơ + bảng giao dịch mẫu).
  - `app/(partner)/partner/dashboard/page.tsx` (Khung `RoleSidebar` Partner + hàng KPI + lịch đặt sân trong ngày & đơn hàng mới).
  - `app/(admin)/admin/dashboard/page.tsx` (Khung `RoleSidebar` Admin + hàng KPI toàn sàn + lưới placeholder 7 biểu đồ & bản đồ VN + bảng cảnh báo mật độ cao).
  - Tạo tạm `app/(public)/ui-preview/page.tsx` (chỉ mở khi `NODE_ENV === 'development'`, gọi `notFound()` nếu khác development): bảng kiểm mẫu tập trung toàn bộ UI Primitives, bảng màu, chữ số `JetBrains Mono`, ô chọn ca sân (`slot-available`, `slot-selected`, `slot-busy`) và banner check-in (`banner-valid`, `banner-rejected`).

#### Hạng mục công việc chi tiết
1. **Sửa điểm lệch ở `lib/` & `proxy.ts`:**
   - `lib/socket.ts`: Khởi tạo singleton `getSocket()` kết nối `NEXT_PUBLIC_WS_URL` với `withCredentials: true`, `autoConnect: false`, hỗ trợ hàm `connectSocket()` / `disconnectSocket()` theo vòng đời đăng nhập.
   - `lib/format.ts`: Xử lý an toàn chuỗi số có phần thập phân hoặc khoảng trắng (ví dụ `"150000.00"` -> cắt phần nguyên trước khi ép `BigInt`) và bổ sung helper format ngày giờ đầy đủ / khoảng giờ ca sân.
   - `lib/tracking.ts`: Đổi endpoint thành `POST /seo-analytics/analytics/events`; lưu bền vững `sessionId` và `UtmAttribution` trong `sessionStorage` với fallback RAM khi SSR.
   - `proxy.ts`: Cho phép đi tiếp khi có `access_token` còn hạn **hoặc** còn cookie `refresh_token`; bổ sung nhánh `NODE_ENV === 'development' && NEXT_PUBLIC_DEV_BYPASS_PROXY === 'true'` để phục vụ duyệt giao diện khung ở Phase 0.
2. **Định nghĩa trọn bộ DTO Types:**
   - `types/shop.ts`: `CategoryItem` (cây cha-con), `ShopItem`, `ProductItem` (`SALE_ONLY` / `RENTAL_ONLY` / `BOTH`), `VenueProductItem`, `CartItem`, `CartShopGroup`, `CartData`, `OrderItemDto`, `OrderDetail`, cùng toàn bộ Request/Query DTO của `marketplace`.
   - `types/promo.ts`: `VoucherItem`, `VoucherValidationResult`, `ReferralDashboardData`, `ReferralRecordItem`, `ReviewItem`, `ReviewSummaryData`, `ChatConversationItem`, `ChatMessageItem`, `UnreadChatSummary`, `RealtimeNotificationPayload`, cùng DTO cho `ai-assistant` (`AiRecommendationData`, `AiSessionData`, `AskAssistantRequest`).
   - `types/analytics.ts`: DTO cho `OverviewResponse`, `RevenueBreakdownResponse`, `BookingHeatmapResponse`, `DistrictDensityResponse`, `ConversionFunnelResponse`, `UtmAttributionResponse`, `OperationalSafetyResponse`, và `SeoArticleItem` (`DRAFT` / `PUBLISHED` / `ARCHIVED`).
3. **Dựng UI Primitives & 4 Layout chuẩn `DESIGN.md`:**
   - Đảm bảo mọi component phẳng, không `<hr>`, không `transition-*`/`animate-*`, vòng focus `outline-primary` có offset, form theo đúng trật tự dọc `label` -> `input` -> `micro-text` / thông báo lỗi màu `error`.
   - `TopNavbar` cố định mép trên (`height: 64px`, bóng rất nhẹ), điều hướng rõ giữa Tìm sân (`booking`), Ghép kèo, Cửa hàng (`shop`), Blog, Giỏ hàng và khu Tài khoản.
   - `RoleSidebar` dùng chung cấu trúc cho `(user)`, `(partner)`, `(admin)` trên nền `surface`, tự thu gọn thành Drawer có lớp phủ tối `40%` trên màn hình nhỏ.

#### Checkpoint 0 (Cổng duyệt bố cục bắt buộc)
1. Chạy `cd client; npx tsc --noEmit; npm run lint` đạt **0 lỗi**.
2. Chạy `npm run dev` duyệt trực tiếp `/ui-preview`, `/`, `/san`, `/shop`, `/tai-khoan`, `/partner/dashboard`, `/admin/dashboard` trên cả Desktop và Mobile.
3. **Chốt với người dùng:** chiều cao `TopNavbar` (`64px`), độ rộng `RoleSidebar`, tỷ lệ cột Split-View `/san` (`40% / 60%`), mật độ bảng quản trị và độ tách biệt thị giác giữa hai nhánh màu `booking` / `shop` trước khi khóa khung chuyển sang Phase 1.

---

### Phase 1: Xác thực, Hồ sơ, Ví nội bộ & Khuyến mãi cá nhân

#### Mục tiêu
Khép kín luồng định danh bằng cookie `HttpOnly`, tự động làm mới token khi hết hạn 15 phút, hoàn thiện trang Đăng nhập/Đăng ký OTP (kèm ghi nhận link giới thiệu `?ref=`), nối trạng thái thực lên `TopNavbar` và hoàn thành Trung tâm Tài khoản cá nhân (Hồ sơ, Sổ địa chỉ, Ví & Nạp ví VietQR realtime, Ví Voucher, Giới thiệu bạn bè).

#### Danh sách file tạo mới / cập nhật
- Cập nhật `client/src/lib/api.ts` (auto-refresh `POST /identity/auth/refresh` single-flight khi gặp `401`), tắt bypass dev ở `client/src/proxy.ts`.
- **`client/src/features/identity/`:**
  - `services/auth.service.ts`, `services/user.service.ts`.
  - `hooks/use-auth.ts` (`useMe`, `useLogin`, `useRegister`, `useVerifyRegisterOtp`, `useForgotPassword`, `useVerifyOtp`, `useResetPassword`, `useChangePassword`, `useLogout`), `hooks/use-profile.ts` (hồ sơ & CRUD địa chỉ).
  - `schemas/auth.schema.ts`, `schemas/profile.schema.ts` (Zod 4).
  - `components/login-form.tsx` (kèm luồng Modal/Step Quên mật khẩu OTP), `components/register-form.tsx`, `components/profile-info-card.tsx`, `components/address-book.tsx`, `components/change-password-form.tsx`, `components/wallet-overview-card.tsx`.
- **`client/src/features/match-payment/` (phần Ví & QR cốt lõi dùng sớm):**
  - `services/payment.service.ts` (`getMyWallet`, `createWalletTopup`, `listMyTransactions`, `payWithWallet`, `createVietQr`).
  - `hooks/use-payment-polling.ts` (lắng nghe Socket.IO `payment_success` kết hợp fallback polling khi socket mất kết nối).
  - `components/viet-qr-box.tsx`, `components/wallet-topup-modal.tsx`.
- **`client/src/features/engage-promo/` (phần Voucher & Referral cá nhân):**
  - `services/voucher.service.ts`, `services/referral.service.ts`.
  - `components/voucher-card.tsx`, `components/referral-box.tsx`.
- **Pages & Layout cập nhật:**
  - `components/layout/top-navbar.tsx` (hiển thị Avatar, `walletBalance` bằng `JetBrains Mono`, badge giỏ hàng/tin nhắn chưa đọc, menu theo Role, nút Đăng xuất).
  - `app/(public)/login/page.tsx`, `app/(public)/register/page.tsx`.
  - `app/(user)/tai-khoan/page.tsx`, `app/(user)/tai-khoan/vouchers/page.tsx`, `app/(user)/tai-khoan/referral/page.tsx`.

#### Hạng mục công việc chi tiết
1. **Luồng Đăng ký OTP & Ghi nhận Giới thiệu (`?ref=`):**
   - Khi người dùng truy cập `/register?ref=DSV-XXXXXX`, tự động lưu mã vào `sessionStorage`, gọi `POST /engage-promo/referrals/:code/click` + bắn sự kiện tracking `CLICK_REFERRAL`, và điền sẵn vào ô `referralCode`.
   - Bước 1 gửi `POST /identity/auth/register` -> chuyển sang bước nhập OTP 6 số kèm đếm ngược cooldown 60 giây (gửi lại OTP bằng cách gọi lại `POST /identity/auth/register`). Bước 2 xác thực `POST /identity/auth/register/verify`, nhận cookie `HttpOnly`, tự động kết nối Socket.IO và gọi `POST /marketplace/cart/merge` (kèm header `x-session-id` nếu có).
2. **Đăng nhập & Bảo vệ Brute-force:**
   - Hiển thị rõ thông báo từ server khi tài khoản bị khóa tạm thời (`lockedUntil` / `423` hoặc `403`) hoặc bị `BANNED`, tôn trọng tham số điều hướng `?next=` sau khi đăng nhập.
3. **Hồ sơ, Sổ địa chỉ, Ví VietQR & Khuyến mãi cá nhân:**
   - `/tai-khoan`: Cập nhật họ tên/SĐT/upload ảnh đại diện (`uploadMediaFile(..., 'avatars')`), CRUD sổ địa chỉ nhận hàng & đặt địa chỉ mặc định, đổi mật khẩu, bảng lịch sử `PaymentTransaction` lọc theo loại giao dịch và `WalletTopupModal` sinh mã VietQR `NAPVI<userId>X<rand6>` tự đóng & cập nhật số dư ngay khi nhận event `payment_success`.
   - `/tai-khoan/vouchers`: Tab voucher cá nhân (`GET /engage-promo/vouchers/my` - gồm thưởng giới thiệu) và voucher công khai đang mở (`GET /engage-promo/vouchers`), hiển thị điều kiện giờ áp dụng/đơn tối thiểu/hạn dùng.
   - `/tai-khoan/referral`: Hiển thị mã `DSV-XXXXXX`, nút sao chép link mời `/?ref=...` hoặc `/register?ref=...`, thống kê lượt click/đăng ký/hoàn tất thanh toán đầu tiên và bảng lịch sử thưởng 2 chiều (`GET /engage-promo/referrals/me`).

#### Checkpoint 1
1. `cd client; npx tsc --noEmit; npm run lint` đạt 0 lỗi.
2. Kịch bản nghiệm thu: Mở `/register?ref=...` -> nhận & xác thực OTP -> tự đăng nhập cookie `HttpOnly` -> `TopNavbar` hiện đúng user & số dư ví -> thêm/sửa/đặt mặc định địa chỉ -> mở modal nạp ví sinh đúng ảnh QR SePay `NAPVI...` -> xem danh sách voucher & link referral.

---

### Phase 2: Đặt sân O2O, Ghép kèo N Thành viên & Thanh toán VietQR

#### Mục tiêu
Hoàn thiện trải nghiệm cốt lõi O2O: Tìm sân Split-View bản đồ Leaflet + định vị GPS bán kính, xem lịch trống & giữ chỗ ca sân 10 phút (`PENDING_HOLD`), phòng ghép kèo chia tiền N thành viên (`TeamMatchMember` & `SplitPaymentShare`), thanh toán Ví nội bộ / VietQR realtime và nhận vé QR Check-in HMAC.

#### Danh sách file tạo mới / cập nhật
- **`client/src/features/booking-o2o/`:**
  - `services/venue.service.ts`, `services/court.service.ts`, `services/booking.service.ts`.
  - `hooks/use-venue-search.ts`, `hooks/use-venue-availability.ts`, `hooks/use-slot-hold-countdown.ts` (lắng nghe thêm `court_slot_updated` và `booking_expired`).
  - `schemas/booking.schema.ts`.
  - `components/venue-map.tsx` (dùng trực tiếp `leaflet`, bọc `next/dynamic(..., { ssr: false })`, import `'leaflet/dist/leaflet.css'`, dọn `map.remove()` khi unmount), `components/venue-card.tsx`, `components/venue-filter-bar.tsx`, `components/slot-picker.tsx`, `components/booking-hold-summary.tsx`, `components/qr-ticket.tsx`.
- **`client/src/features/match-payment/`:**
  - `services/match.service.ts`.
  - `hooks/use-team-match.ts` (đồng bộ realtime `match_joined`, `match_booking_attached`, `match_booking_detached`, `match_hold_extended`, `match_expired`, `split_share_expired`).
  - `schemas/match.schema.ts`.
  - `components/match-card.tsx`, `components/create-match-modal.tsx`, `components/join-match-box.tsx`, `components/attach-match-booking-modal.tsx`, `components/split-share-card.tsx`, `components/viet-qr-payment-modal.tsx`.
- **Pages cập nhật:**
  - `app/(public)/page.tsx` (nối dữ liệu thật cho khu cụm sân nổi bật & kèo đang mở).
  - `app/(public)/san/page.tsx`, `app/(public)/san/[slug]/page.tsx`.
  - `app/(public)/keo/page.tsx`, `app/(public)/keo/[inviteCode]/page.tsx`.
  - `app/(user)/tai-khoan/bookings/page.tsx`, `app/(user)/tai-khoan/bookings/[code]/page.tsx`.

#### Hạng mục công việc chi tiết
1. **Tìm sân Bản đồ Split-View & GPS đa tầng (`/san`):**
   - Nối API `GET /booking-o2o/venues` vào khung Split-View 40%/60% đã chốt ở Phase 0.
   - Đồng bộ 2 chiều: bấm/hover thẻ sân -> `map.flyTo` mở popup marker; bấm marker -> cuộn nổi bật thẻ sân; kéo bản đồ (`moveend`) -> hiện nút "Tìm trong khu vực này".
   - Nút **"Tìm sân gần tôi"**: bật GPS đa tầng (`watchPosition` độ chính xác cao -> fallback `getCurrentPosition` -> fallback tâm tỉnh/thành đã chọn hoặc `VIETNAM_DEFAULT_CENTER`), vẽ vòng bán kính `L.circle` (≤ 30km) và bắn sự kiện tracking `SEARCH_VENUE` kèm tọa độ.
2. **Chi tiết Cụm sân & Giữ chỗ 10 phút (`/san/[slug]`):**
   - Bắn tracking `VIEW_VENUE`; tải `GET /booking-o2o/venues/:slug` và lịch trống `GET /booking-o2o/venues/:venueId/availability` theo ngày, bộ môn, thời lượng ca (`30` hoặc `60` phút).
   - `SlotPicker` hiển thị giá từng ô trực tiếp từ `AvailabilitySlot.price` và nhãn `slotCategory` từ server (tuyệt đối không tự nhân giá ở client). Cho phép kiểm tra thử voucher qua `POST /engage-promo/vouchers/validate` (`appliesTo: BOOKING`, truyền `slotStartTime`/`slotEndTime`).
   - Bấm giữ chỗ gọi `POST /booking-o2o/bookings` (đính kèm `sessionId` & UTM từ `lib/tracking.ts`), bắn `BOOKING_CREATED`, mở `VietQrPaymentModal` hoặc điều hướng sang `/tai-khoan/bookings/[code]` kèm đồng hồ đếm ngược 10 phút `JetBrains Mono`.
3. **Ghép kèo N Thành viên & Chia tiền linh hoạt (`/keo` & `/keo/[inviteCode]`):**
   - Bảng kèo công khai lọc theo `sportType`, `skillLevel`, `province`, `district`, `date`, `neededSlots`; tạo phòng ghép mới (`hostSlots` / `targetSlots`) chưa cần găm sân trước.
   - Trong phòng `/keo/[inviteCode]`: thành viên tham gia theo số suất (`POST /invite/:inviteCode/join`) hoặc rời phòng. Khi đủ `currentSlots === targetSlots` (`MATCHED`), Host mở `AttachMatchBookingModal` chọn sân & ca trống để gắn booking `SPLIT_MATCH` (`POST /team-matches/:id/booking`).
   - Hiển thị rõ cơ chế giữ sân 2 nấc (`ADR-11`): giữ 10 phút đầu để Host đóng phần mình; ngay khi Host `PAID`, nhận event `match_hold_extended` cập nhật hạn mới (tối đa 2 giờ) cho các thành viên còn lại áp voucher riêng (`POST /team-matches/:id/my-share/voucher`) và thanh toán qua Ví hoặc VietQR (`SPS...`); kèm nút **Host trả bù phần còn thiếu** (`coverRemainingMatchId` -> Ví hoặc VietQR `SPSA...`).
4. **Quản lý Lịch đặt & Vé QR Check-in (`/tai-khoan/bookings/*`):**
   - Giải quyết ánh xạ `[code]` <-> `booking.id` an toàn để xem chi tiết, thanh toán tiếp khi còn hạn `holdExpiresAt`, hủy giữ chỗ (`PATCH /bookings/:id/cancel`) và hiển thị mã QR Check-in (`qrcode.react` render `ticketInfo.qrToken`) khi trạng thái đạt `CONFIRMED`.

#### Checkpoint 2
1. `cd client; npx tsc --noEmit; npm run lint` đạt 0 lỗi.
2. Kịch bản nghiệm thu: Tìm sân GPS trên `/san` -> chọn ca & giữ chỗ 10p tại `/san/[slug]` -> tạo kèo ghép đủ suất tại `/keo/[inviteCode]` & gắn sân chia tiền -> thanh toán bằng Ví nội bộ / VietQR -> nhận vé QR Check-in hợp lệ.

---

### Phase 3: Sàn TMĐT, Dịch vụ tại sân, Đánh giá, Chat Realtime & Trợ lý AI

#### Mục tiêu
Hoàn thiện mảng Thương mại điện tử B2C + Cho thuê/Mua đồ đi kèm ca sân (`PICKUP_AT_VENUE` & thanh toán gộp 1 mã VietQR `GOPB...`), đồng bộ giỏ hàng DB cho cả Guest và User, tích hợp Đánh giá 2 chiều, Hộp thư Chat hỗ trợ realtime và Widget Trợ lý AI toàn cục.

#### Danh sách file tạo mới / cập nhật
- **`client/src/features/marketplace/`:**
  - `services/category.service.ts`, `services/shop.service.ts`, `services/product.service.ts`, `services/venue-product.service.ts`, `services/cart.service.ts` (luôn gửi kèm header `x-session-id` từ `getAnalyticsSessionId()`), `services/order.service.ts`.
  - `hooks/use-cart.ts`, `hooks/use-marketplace-filter.ts`, `hooks/use-orders.ts`.
  - `schemas/checkout.schema.ts`.
  - `components/category-tree.tsx`, `components/product-card.tsx`, `components/shop-header-card.tsx`, `components/shop-cart-group.tsx`, `components/checkout-form.tsx`, `components/venue-product-tab.tsx` (nhúng vào `/san/[slug]`).
- **`client/src/features/engage-promo/`:**
  - `services/review.service.ts`, `services/chat.service.ts`.
  - `hooks/use-chat-socket.ts` (lắng nghe `new_message`, `chat_closed`, `notification` và cập nhật badge unread trên `TopNavbar`).
  - `components/voucher-selector.tsx`, `components/review-summary-box.tsx`, `components/review-list.tsx`, `components/review-form-modal.tsx`, `components/support-chat-button.tsx`, `components/chat-inbox-layout.tsx`.
- **`client/src/features/ai-assistant/`:**
  - `services/ai.service.ts`.
  - `components/ai-assistant-widget.tsx` (nhúng vào `app/(public)/layout.tsx`).
- **Pages cập nhật:**
  - `app/(public)/shop/page.tsx`, `app/(public)/shop/[category]/page.tsx`, `app/(public)/shop/product/[slug]/page.tsx`, `app/(public)/cua-hang/[slug]/page.tsx`.
  - `app/(public)/shop/cart/page.tsx`, `app/(public)/shop/checkout/page.tsx`.
  - `app/(public)/san/[slug]/page.tsx` (nhúng thêm `VenueProductTab`, `ReviewList` & `SupportChatButton`).
  - `app/(user)/tai-khoan/bookings/[code]/dich-vu/page.tsx`.
  - `app/(user)/tai-khoan/orders/page.tsx`, `app/(user)/tai-khoan/orders/[code]/page.tsx`.
  - `app/(user)/tai-khoan/messages/page.tsx`.

#### Hạng mục công việc chi tiết
1. **Duyệt Sàn TMĐT & Gian hàng (`/shop/*`, `/cua-hang/[slug]`):**
   - Kiểm tra `RESERVED_SHOP_SLUGS` (`cart`, `checkout`, `product`) trong `/shop/[category]` -> gọi `notFound()` nếu trùng.
   - Hỗ trợ lọc theo danh mục cha-con, khoảng giá, bộ môn, loại hình kinh doanh (`SALE_ONLY` / `RENTAL_ONLY` / `BOTH`), tỉnh/quận; bắn tracking `VIEW_PRODUCT` khi mở chi tiết sản phẩm và `ADD_TO_CART` khi thêm vào giỏ.
2. **Giỏ hàng DB theo từng Shop & Checkout (`/shop/cart`, `/shop/checkout`):**
   - Giỏ hàng đọc từ `GET /marketplace/cart`, gom nhóm hiển thị theo từng `Shop`. Mỗi lần bấm thanh toán chỉ thực hiện cho **1 nhóm `Shop`** (nếu chưa đăng nhập thì chuyển sang `/login?next=/shop/checkout`).
   - Trên `/shop/checkout`: bắn `BEGIN_CHECKOUT`, cho phép chọn địa chỉ từ Sổ địa chỉ (`DELIVERY`) hoặc nhận tại sân (`PICKUP_AT_VENUE`), kiểm tra mã giảm giá qua `POST /engage-promo/vouchers/validate` (hiển thị đúng số tiền giảm server trả về), tạo đơn `POST /marketplace/orders` (kèm `sessionId` & UTM), bắn `PURCHASE` và mở thanh toán Ví nội bộ hoặc `VietQrPaymentModal` (`ORD...`).
3. **Đặt Dịch vụ / Thuê đồ tại sân & Thanh toán Gộp (`/tai-khoan/bookings/[code]/dich-vu`):**
   - Tải danh mục hàng bán & đồ thuê phân bổ riêng tại cụm sân của booking (`GET /marketplace/venue-products/venues/:venueId`), cho phép chọn `itemType: SALE` hoặc `RENTAL` (kèm `rentalSlots`).
   - Tạo đơn kênh `VENUE_PAGE` + `PICKUP_AT_VENUE` gắn `venueId` và `bookingId`. Nếu `Booking` gốc đang ở trạng thái `PENDING_HOLD` (chưa `PAID`), cho phép chọn **Thanh toán gộp 1 lần** bằng Ví hoặc 1 mã VietQR duy nhất `{ bookingId, orderId }` (`GOPB<bookingId>O<orderId>`) qua `VietQrPaymentModal`.
4. **Đánh giá, Chat Hỗ trợ Realtime & Trợ lý AI:**
   - Gửi đánh giá kèm ảnh (`uploadMediaFile(..., 'reviews')`) từ trang chi tiết Booking đã hoàn tất hoặc trang chi tiết Order đã nhận hàng.
   - Nút "Chat với chủ sân / chủ shop" gọi `POST /engage-promo/chats` mở hội thoại `VENUE_SUPPORT` hoặc `SHOP_SUPPORT` và dẫn tới `/tai-khoan/messages` (giao diện 2 cột danh sách hội thoại + khung chat realtime Socket.IO, đánh dấu đã đọc `POST /chats/:chatId/read`).
   - `AiAssistantWidget`: Khách chưa đăng nhập xem được thẻ gợi ý nhanh (`GET /ai/assistant/recommendations`); người dùng đã đăng nhập tải lịch sử phiên (`GET /ai/assistant/session`) và chat tư vấn sân/dụng cụ (`POST /ai/assistant/ask`).

#### Checkpoint 3
1. `cd client; npx tsc --noEmit; npm run lint` đạt 0 lỗi.
2. Kịch bản nghiệm thu: Thêm sản phẩm khi chưa đăng nhập -> đăng nhập tự gộp giỏ -> checkout 1 Shop & thanh toán -> mở booking đang giữ chỗ để thuê thêm vợt/nước tại sân và quét thanh toán gộp `GOPB...` -> gửi đánh giá -> chat realtime với chủ sân & hỏi đáp trên `AiAssistantWidget`.

---

### Phase 4: Portal Partner (Quản lý Sân, Cửa hàng & CSKH)

#### Mục tiêu
Hoàn thiện toàn bộ phân hệ điều hành dành cho Đối tác (`UserRole.PARTNER`): theo dõi doanh thu sân & phụ trợ, CRUD cụm sân ghim bản đồ + cấu hình giá ca sân, quét vé QR check-in khách đến sân, vận hành gian hàng & phân bổ đồ bán/thuê xuống từng sân, xử lý đơn hàng, tạo voucher riêng, phản hồi đánh giá và chat CSKH realtime.

#### Danh sách file tạo mới / cập nhật
- **`client/src/features/booking-o2o/` (phần Partner):**
  - `components/venue-pin-picker.tsx` (`leaflet` `ssr: false` + Nominatim reverse geocoding `Accept-Language: vi`, debounce `800ms`), `components/partner-venue-form-modal.tsx`, `components/court-pricing-editor.tsx` (cấu hình `pricingRules` theo thứ & khung giờ không chồng lấn), `components/qr-scanner-box.tsx` (nhập/quét `qrToken` + hiển thị `banner-valid` / `banner-rejected`).
  - `schemas/venue.schema.ts`, `schemas/court.schema.ts`.
- **`client/src/features/marketplace/` (phần Partner):**
  - `components/partner-shop-form.tsx`, `components/partner-product-form-modal.tsx`, `components/venue-product-assign-modal.tsx`, `components/partner-order-table.tsx`.
  - `schemas/product.schema.ts`, `schemas/shop.schema.ts`.
- **`client/src/features/engage-promo/` (phần Partner):**
  - `components/partner-voucher-form-modal.tsx`, `components/partner-review-reply-modal.tsx`.
  - `schemas/voucher.schema.ts`.
- **Pages cập nhật (`client/src/app/(partner)/partner/`):**
  - `dashboard/page.tsx`, `venues/page.tsx`, `venues/[id]/products/page.tsx`, `bookings/page.tsx`, `checkin/page.tsx`, `shop/page.tsx`, `products/page.tsx`, `orders/page.tsx`, `vouchers/page.tsx`, `reviews/page.tsx`, `messages/page.tsx`.

#### Hạng mục công việc chi tiết
1. **Dashboard & Kết nối Room Socket.IO của Partner:**
   - Khi vào khu `/partner/*`, tự động emit `join_venue` cho các `venueId` sở hữu và `join_shop` cho `shopId` sở hữu để nhận thông báo realtime (`booking_paid`, `order_paid`, `court_slot_updated`, `new_message`, `notification`).
   - `/partner/dashboard`: Nối API `/seo-analytics/analytics/{overview, revenue-breakdown}` (đã tự scope theo `ownerId`) kết hợp danh sách ca sân sắp diễn ra trong ngày và đơn hàng chờ xác nhận.
2. **Quản lý Cụm sân, Sân con & Check-in QR:**
   - `/partner/venues`: Danh sách cụm sân của tôi (`GET /booking-o2o/venues/mine`), tạo/sửa cụm sân kèm upload ảnh (`folder: 'venues'`), ghim tọa độ `VenuePinPicker`, tùy chọn `enableServiceCounter`, quản lý danh sách sân con (`Court`) và trình soạn `pricingRules` (`OFF_PEAK` / `STANDARD` / `PEAK_HOUR`).
   - `/partner/bookings` & `/partner/checkin`: Xem lịch đặt theo cụm sân/ngày/sân con (`GET /booking-o2o/venues/:venueId/bookings`), xác thực vé QR khách đến sân (`POST /booking-o2o/bookings/check-in`) với banner kết quả `64px` rõ nét (`banner-valid` màu `booking` / `banner-rejected` màu `error`) và nút hoàn tất ca (`PATCH /bookings/:id/complete`).
3. **Quản lý Shop, Sản phẩm, Phân bổ Đồ thuê tại sân & CSKH:**
   - `/partner/shop`: Đọc `GET /marketplace/shops/me` (nếu chưa có Shop thì hiển thị form khởi tạo `POST /marketplace/shops`; nếu đã có thì cập nhật `PUT /marketplace/shops/:shopId`).
   - `/partner/products` & `/partner/venues/[id]/products`: CRUD sản phẩm gốc của Shop (`Product`) và gán tồn kho + giá bán/giá thuê theo ca riêng cho từng cụm sân (`VenueProduct`).
   - `/partner/orders`, `/partner/vouchers`, `/partner/reviews`, `/partner/messages`: Chuyển trạng thái xử lý đơn hàng (`CONFIRMED` -> `PREPARING` -> `SHIPPING` -> `COMPLETED`), tạo/sửa/xóa mã giảm giá của Shop, trả lời đánh giá của khách (`POST /reviews/:reviewId/reply`) và chat hỗ trợ trực tiếp.

#### Checkpoint 4
1. `cd client; npx tsc --noEmit; npm run lint` đạt 0 lỗi.
2. Kịch bản nghiệm thu: Đăng nhập tài khoản `PARTNER` -> tạo cụm sân ghim bản đồ + thêm sân con & khung giá -> tạo sản phẩm & phân bổ đồ thuê vào sân -> quét mã `qrToken` check-in thành công -> cập nhật trạng thái đơn hàng -> tạo voucher Shop -> phản hồi đánh giá & trả lời chat khách hàng.

---

### Phase 5: Portal Admin BI, Public SEO & Nghiệm thu Tổng thể

#### Mục tiêu
Hoàn thiện trung tâm điều hành toàn sàn cho Quản trị viên (`UserRole.ADMIN`) với 7 biểu đồ ECharts + Bản đồ Choropleth Việt Nam, các màn hình kiểm duyệt thực thể & giám sát `SecurityAuditLog`, đồng thời hoàn thiện hệ thống Public Blog/Local SEO, JSON-LD, `sitemap.ts` động và rà soát nghiệm thu chất lượng toàn dự án.

#### Danh sách file tạo mới / cập nhật
- **`client/src/features/seo-analytics/`:**
  - `services/analytics.service.ts`, `services/seo-article.service.ts`.
  - `hooks/use-admin-analytics.ts`, `hooks/use-seo-articles.ts`.
  - `schemas/seo-article.schema.ts`.
  - **Các component BI ECharts (bọc `next/dynamic(..., { ssr: false })`):**
    1. `components/bi-kpi-strip.tsx` (`/analytics/overview`)
    2. `components/revenue-breakdown-chart.tsx` (`/analytics/revenue-breakdown` - tối đa 3 chuỗi màu `booking`, `shop`, `secondary`)
    3. `components/booking-heatmap-chart.tsx` (`/analytics/heatmap` - ma trận Thứ × Giờ)
    4. `components/vietnam-density-map.tsx` (`/analytics/districts` + `public/geo/vietnam.geojson` có Hoàng Sa & Trường Sa)
    5. `components/district-ranking-chart.tsx` (`/analytics/districts` - thanh ngang đơn sắc `secondary` giảm dần cho > 3 nhóm theo đúng `DESIGN.md`)
    6. `components/conversion-funnel-chart.tsx` (`/analytics/funnel` - phễu 5 bước chuyển đổi)
    7. `components/utm-attribution-chart.tsx` (`/analytics/utm-attribution`)
    8. `components/operational-safety-panel.tsx` (`/analytics/operational-safety` - biểu đồ sức khỏe thanh toán/tỷ lệ hủy + bảng cảnh báo IP click ảo & sự cố bảo mật)
  - `components/seo-article-card.tsx`, `components/seo-article-view.tsx` (`react-markdown` + CTA động), `components/admin-article-editor-modal.tsx`.
- **`client/src/features/identity/` (phần Admin):**
  - `components/admin-user-table.tsx`, `components/security-log-table.tsx`.
- **Pages cập nhật:**
  - `(admin)/admin/dashboard/page.tsx`, `users/page.tsx`, `venues/page.tsx`, `shops/page.tsx`, `categories/page.tsx`, `products/page.tsx`, `orders/page.tsx`, `vouchers/page.tsx`, `reviews/page.tsx`, `blog/page.tsx`, `security/page.tsx`.
  - `(public)/blog/page.tsx`, `(public)/blog/[slug]/page.tsx`, `(public)/san/khu-vuc/[district]/[sport]/page.tsx`.
  - `app/sitemap.ts` (nạp động `Venue`, `Shop`, `Product`, `Category`, `SeoArticle` qua `GET /seo-analytics/articles/sitemap` và các endpoint public list).
  - Xóa route dev tạm `app/(public)/ui-preview/page.tsx` và gỡ bỏ nhánh dev bypass trong `proxy.ts` (nếu còn).

#### Hạng mục công việc chi tiết
1. **Dashboard BI & Giám sát Vận hành (`/admin/dashboard`, `/admin/security`):**
   - Bộ lọc thời gian (`from`, `to`), khu vực (`district`), bộ môn (`sportType`), nguồn chiến dịch (`utmSource`) đồng bộ toàn bộ 7 biểu đồ + bản đồ nhiệt Việt Nam.
   - `/admin/security`: Tra cứu `SecurityAuditLog` (`GET /identity/audit-logs`) lọc kết hợp `userId`, `actionType` (14 loại), `severity` (`INFO` / `WARNING` / `CRITICAL`), khoảng ngày.
2. **Quản trị Thực thể Toàn sàn (`/admin/*`):**
   - `/admin/users`: Tìm kiếm, lọc role/status, khóa/mở khóa `BANNED`, gỡ khóa đăng nhập tạm thời (`POST /identity/users/:id/unlock`), đổi vai trò (`USER` / `PARTNER` / `ADMIN`), vô hiệu hóa thao tác trên chính tài khoản Admin đang đăng nhập.
   - `/admin/venues` & `/admin/shops`: Duyệt (`ACTIVE`), từ chối (`REJECTED`) hoặc tạm ngưng (`SUSPENDED`) cụm sân/gian hàng; điều chỉnh tỷ lệ hoa hồng Shop (`PATCH /marketplace/shops/:shopId/commission`).
   - `/admin/categories`, `/admin/products`, `/admin/orders`, `/admin/vouchers`, `/admin/reviews`, `/admin/blog`: CRUD cây danh mục sản phẩm, ẩn/hiện sản phẩm & đánh giá vi phạm, giám sát đơn toàn sàn, quản lý voucher hệ thống và xuất bản bài viết `SeoArticle`.
3. **Public SEO, Local Landing Page & Tracking khép kín:**
   - `/san/khu-vuc/[district]/[sport]`: Trang đích Local SEO SSR cho từng khu vực & bộ môn, gắn canonical URL và danh sách sân khớp bộ lọc.
   - `/blog` & `/blog/[slug]`: Render nội dung tư vấn Markdown giới hạn độ rộng đọc `max-w-3xl` chuẩn `DESIGN.md`, nhúng CTA dẫn về tìm sân/sản phẩm liên quan.
   - Hoàn thiện `generateMetadata()` (`title`, `description`, `alternates.canonical`) và nhúng `<script type="application/ld+json">` từ `lib/seo.ts` (`SportsActivityLocation`, `Product`, `Article`) trên toàn bộ 7 nhóm route mục tiêu.

#### Checklist Nghiệm thu Cuối (Phase 5)
1. Chạy `cd client; npx tsc --noEmit; npm run lint` đạt **0 lỗi, 0 warning, 0 `any`, 0 `@ts-ignore`, 0 `eslint-disable`** (chỉ chạy thêm `npm run build` khi người dùng xác nhận yêu cầu).
2. Kiểm tra tuân thủ **100% `DESIGN.md`**: không có class `animate-*` / `transition-*`, không có thẻ `<hr>`, không có emoji hoặc em dash trên UI, mọi số tiền/mã giao dịch/đếm ngược dùng `JetBrains Mono` + `tabular-nums`.
3. Mọi nút ghi giao dịch đều khóa `disabled={isSubmitting}`; mọi màn hình dữ liệu đều có đủ 3 trạng thái `loading` / `error` / `empty`.
4. Không tồn tại bất kỳ công thức tự tính giá ca sân, giảm giá voucher hay phí vận chuyển nào ở phía `client/`.
5. Cập nhật `.agents/docs/progress.md` và `.agents/docs/decisions.md` tổng kết hoàn thành Frontend.

---

## 5. Bảng Tra cứu Nhanh Sự kiện Realtime & Tracking

### 5.1. Sự kiện Socket.IO (`client/src/lib/socket.ts` <-> `server/`)

| Nhóm | Tên sự kiện (`socket.on`) | Phòng nhận | Hành động cập nhật UI tại `client/` |
| :--- | :--- | :--- | :--- |
| **Thanh toán** | `payment_success` | `user:<id>` | Đóng `VietQrPaymentModal` / `WalletTopupModal`, hiện toast thành công, invalidate query ví / booking / order / match |
| **Thanh toán Partner** | `booking_paid`, `order_paid` | `venue:<id>`, `shop:<id>` | Cập nhật danh sách lịch đặt sân / đơn hàng mới trên Portal Partner |
| **Lịch sân & Hết hạn** | `court_slot_updated` | `venue:<id>` | Invalidate lưới `availability` trên màn hình chọn ca và lịch đặt Partner |
| **Lịch sân & Hết hạn** | `booking_expired`, `split_share_expired` | `user:<id>` | Dừng đồng hồ đếm ngược, chuyển trạng thái hết hạn giữ chỗ và nhắc chọn lại ca |
| **Ghép kèo** | `match_joined`, `match_expired` | `user:<id>` | Invalidate chi tiết phòng `/keo/[inviteCode]` (cập nhật `currentSlots` / trạng thái kèo) |
| **Ghép kèo** | `match_booking_attached`, `match_booking_detached`, `match_hold_extended` | `user:<id>` | Cập nhật thông tin sân gắn với kèo, danh sách `SplitPaymentShare` và mốc `holdExpiresAt` mới (gia hạn 2h) |
| **Chat & Hệ thống** | `new_message`, `chat_closed` | `user:<id>`, `venue:<id>`, `shop:<id>` | Đẩy tin nhắn mới vào khung chat / `AiAssistantWidget`, cập nhật badge chưa đọc |
| **Thông báo chung** | `notification`, `ws_error` | `user:<id>`, `venue:<id>`, `shop:<id>`, `admin` | Hiển thị toast tĩnh (`ToastProvider`) và làm mới dữ liệu liên quan |

### 5.2. Chín (09) Sự kiện Hành vi (`POST /seo-analytics/analytics/events`)

1. `PAGE_VIEW` — Tự động bắn tại `TrackingProvider` mỗi khi đổi route (kèm lưu UTM vào `sessionStorage`).
2. `SEARCH_VENUE` — Khi tìm kiếm/lọc sân hoặc bấm "Tìm sân gần tôi" trên `/san` (gửi kèm `searchDistrict`, `userLatitude`, `userLongitude`).
3. `VIEW_VENUE` — Khi mở trang chi tiết cụm sân `/san/[slug]` (`targetEntityType: 'VENUE'`, `targetEntityId`).
4. `VIEW_PRODUCT` — Khi mở trang chi tiết sản phẩm `/shop/product/[slug]` (`targetEntityType: 'PRODUCT'`, `targetEntityId`).
5. `CLICK_REFERRAL` — Khi truy cập link có tham số `?ref=DSV-...`.
6. `ADD_TO_CART` — Khi thêm sản phẩm bán/thuê vào giỏ hàng.
7. `BEGIN_CHECKOUT` — Khi vào màn hình xác nhận đặt hàng `/shop/checkout` hoặc `/tai-khoan/bookings/[code]/dich-vu`.
8. `BOOKING_CREATED` — Khi tạo giữ chỗ sân thành công (`POST /booking-o2o/bookings` hoặc gắn sân kèo).
9. `PURCHASE` — Khi đặt đơn hàng thành công hoặc nhận xác nhận thanh toán hoàn tất.
