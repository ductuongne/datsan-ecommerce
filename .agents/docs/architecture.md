datsan-ecommerce/
├── .agents/                          # Ngữ cảnh & luật cho AI coding agent
│   ├── plan-summary.md               # Nghiệp vụ, 18 bảng DB, lộ trình 4 tuần
│   ├── rules/
│   │   ├── frontend.md               # Cách code UI: server/client, fetch, SEO, XSS
│   │   ├── backend.md                # Phân tầng, transaction, state machine, bảo mật
│   ├──docs/
│   │   ├── progress.md               # Tiến độ: đã làm, chưa xong, việc kế tiếp
│   │   └── decisions.md              # Các quyết định kỹ thuật quan trọng
│   └──   
├── .github/                          
├── prisma/
│   ├── schema.prisma                 
│   ├── migrations/                   # Lịch sử migration PostgreSQL
│   └── seed.ts                       # Dữ liệu mẫu 
├── public/                           
├── src/
│   ├── proxy.ts                      # Next.js 16: chặn request & kiểm tra role thô
│   ├── app/
│   │   ├── layout.tsx                # Root layout
│   │   ├── globals.css               # Tailwind + import theme.css + reduced-motion
│   │   ├── theme.css                 # SINH TỰ ĐỘNG từ DESIGN.md (không sửa tay)
│   │   ├── sitemap.ts                # Sitemap động (sân, danh mục shop, sản phẩm, blog)
│   │   ├── robots.ts                 # robots.txt chuẩn Organic SEO
│   │   ├── (public)/                 # Giao diện công khai (SSR/SEO)
│   │   │   ├── page.tsx              # Trang chủ
│   │   │   ├── login/page.tsx        # Đăng nhập
│   │   │   ├── register/page.tsx     # Đăng ký (nhận mã referral)
│   │   │   ├── san/
│   │   │   │   ├── page.tsx          # Tìm sân theo bản đồ Leaflet & bán kính
│   │   │   │   ├── [district]/[sport]/page.tsx   # Trang SEO theo quận & môn
│   │   │   │   └── chi-tiet/[slug]/page.tsx      # Chi tiết cụm sân & chọn khung giờ
│   │   │   ├── shop/
│   │   │   │   ├── page.tsx          # Trang chủ Shop B2C
│   │   │   │   ├── [category]/page.tsx           # Danh mục sản phẩm chuẩn SEO
│   │   │   │   ├── product/[slug]/page.tsx       # Chi tiết sản phẩm
│   │   │   │   ├── cart/page.tsx                 # Giỏ hàng (đọc/ghi từ DB)
│   │   │   │   └── checkout/page.tsx             # Thanh toán đơn Shop B2C
│   │   │   └── blog/
│   │   │       ├── page.tsx          # Danh sách bài viết
│   │   │       └── [slug]/page.tsx   # Chi tiết Blog Markdown + CTA động
│   │   ├── (player)/                 # Khu vực Người chơi (PLAYER)
│   │   │   └── tai-khoan/
│   │   │       ├── bookings/page.tsx # Lịch sử đặt sân & vé QR
│   │   │       ├── orders/page.tsx   # Lịch sử đơn Shop B2C
│   │   │       ├── vouchers/page.tsx # Ví voucher
│   │   │       └── referral/page.tsx # Link giới thiệu & thống kê
│   │   ├── (owner)/                  # Khu vực Chủ sân (OWNER)
│   │   │   └── owner/
│   │   │       ├── dashboard/page.tsx# Dashboard rút gọn, scope = cụm sân của owner
│   │   │       ├── venues/page.tsx   # Quản lý cụm sân, sân con & bảng giá
│   │   │       ├── bookings/page.tsx # Danh sách lịch đặt của cụm sân
│   │   │       └── checkin/page.tsx  # Quét/nhập vé QR HMAC check-in
│   │   ├── (admin)/                  # Khu vực Quản trị (ADMIN)
│   │   │   └── admin/
│   │   │       ├── dashboard/page.tsx# Dashboard đầy đủ, scope = toàn sàn
│   │   │       ├── venues/page.tsx   # Duyệt cụm sân mới
│   │   │       ├── products/page.tsx # CRUD sản phẩm Shop B2C
│   │   │       ├── orders/page.tsx   # Quản lý trạng thái đơn Shop
│   │   │       ├── vouchers/page.tsx # Quản lý mã giảm giá
│   │   │       ├── blog/page.tsx     # CRUD bài viết Blog Markdown
│   │   │       └── security/page.tsx # Giám sát SecurityAuditLog
│   │   └── api/                      # Route Handler mỏng: auth/CSRF/rate limit → Zod → service
│   │       ├── auth/                 # login, register, logout, me
│   │       ├── venues/               # search (Bounding Box + Haversine), [id]/slots
│   │       ├── bookings/             # tạo giữ chỗ 10p, hủy đơn, check-in QR HMAC
│   │       ├── shop/
│   │       │   ├── products/         # Danh sách & chi tiết sản phẩm
│   │       │   ├── cart/             # GET/POST/PATCH/DELETE giỏ hàng DB
│   │       │   └── orders/           # Tạo ShopOrder từ Cart DB, hủy đơn
│   │       ├── vouchers/             # Kiểm tra & danh sách voucher khả dụng
│   │       ├── referrals/            # Ghi nhận ReferralClick & chống tự mời
│   │       ├── webhooks/sepay/       # Đối soát VietQR/SePay (idempotent) + mock dev
│   │       ├── analytics/            # Ghi AnalyticsEvent; dashboard/ trả dữ liệu theo role (không nhận ownerId)
│   │       └── admin/                # CRUD admin & đọc SecurityAuditLog
│   ├── services/                     # Nghiệp vụ, state machine, điều phối transaction (KHÔNG gọi Prisma)
│   │   ├── auth.service.ts
│   │   ├── venue.service.ts
│   │   ├── booking.service.ts        # Giữ chỗ 10p, state machine, check-in
│   │   ├── cart.service.ts           # Giỏ hàng DB (Cart + CartItem)
│   │   ├── shop.service.ts           # Tạo ShopOrder, trừ/hoàn tồn kho
│   │   ├── voucher.service.ts        # Validate 6 điều kiện (nhận tx từ nơi gọi)
│   │   ├── referral.service.ts       # Ghi nhận click, phát hiện tự giới thiệu
│   │   ├── webhook.service.ts        # Đối soát SePay BK.../SH...
│   │   ├── blog.service.ts           # Sanitize Markdown & CTA động
│   │   └── analytics.service.ts      # getDashboard(scope, range): ADMIN toàn sàn, OWNER theo cụm sân
│   ├── repositories/                 # Nơi DUY NHẤT chứa Prisma query (mỗi hàm nhận db: Db = prisma)
│   │   ├── tx.ts                     # Type Db/Tx + runInTransaction (nơi duy nhất gọi $transaction)
│   │   ├── selects.ts                # Khối select dùng chung (User không có passwordHash...)
│   │   ├── user.repo.ts
│   │   ├── venue.repo.ts             # Bounding Box query, sân con, bảng giá
│   │   ├── booking.repo.ts           # Booking + BookingSlotLock, dịch P2002 → SlotConflictError
│   │   ├── cart.repo.ts
│   │   ├── shop.repo.ts              # Product, ShopOrder; tryDecrementStock trả boolean
│   │   ├── voucher.repo.ts           # Tăng usedCount atomic
│   │   ├── referral.repo.ts
│   │   ├── payment.repo.ts           # PaymentTransaction (sepayTxId @unique)
│   │   ├── blog.repo.ts
│   │   ├── audit.repo.ts             # SecurityAuditLog
│   │   └── analytics.repo.ts         # Query dùng chung, tham số ownerId? tùy chọn
│   ├── components/                   # Chia theo miền nghiệp vụ
│   │   ├── booking/                  # SlotPicker, VenueCard, QrTicket, QrScanner
│   │   ├── shop/                     # ProductCard, CartView, CheckoutForm
│   │   ├── map/                      # VenueMap + VenueMapClient (Leaflet, ssr: false)
│   │   ├── charts/                   # 7 widget ECharts + wrapper client (ssr: false)
│   │   ├── dashboard/                # DashboardView, KpiCard: dùng chung cho Admin và Owner
│   │   └── ui/                       # Navbar, Button, Modal, Badge, Table (không nghiệp vụ)
│   ├── lib/                          # Tiện ích thuần & cấu hình lõi
│   │   ├── prisma.ts                 # Prisma Client singleton (chỉ repositories/ import)
│   │   ├── auth.ts                   # JWT (jose) + HttpOnly cookie helper
│   │   ├── geo.ts                    # Bounding Box + Haversine
│   │   ├── qr.ts                     # Ký & xác thực HMAC-SHA256
│   │   ├── security.ts               # CSRF Origin, rate limit, ghi SecurityAuditLog
│   │   ├── format.ts                 # formatVnd, formatDate dùng chung
│   │   └── validations/              # Zod schemas theo miền (auth, booking, shop, voucher...)
│   └── types/                        # Kiểu TypeScript & chuẩn API response chung (gồm DashboardDto)
├── AGENTS.md                         # Hiến pháp gốc cho AI coding agent
├── openapi.yaml                      # Đặc tả API
├── CONTRIBUTING.md                   # Quy ước Git/PR
├── .env.example                      # Biến môi trường mẫu (không chứa secret)
├── .env                              # Biến môi trường thật (bị chặn trong .gitignore)
├── .gitignore
├── next.config.ts                    # HTTP Security Headers & cấu hình domain ảnh
├── package.json
└── tsconfig.json