datsan-ecommerce/
├── .agents/                                  # Ngữ cảnh & quy tắc dành riêng cho AI coding agent
│   ├── DESIGN.md                             # Design System chuẩn google-labs-code/design.md
│   ├── plan-summary.md                       # Tổng quan nghiệp vụ, 24 bảng Prisma & lộ trình
│   ├── docs/
│   │   ├── architecture.md                   # Cây thư mục chuẩn của monorepo
│   │   ├── progress.md                       # Tiến độ thực hiện theo từng phân hệ
│   │   └── decisions.md                      # Các quyết định kiến trúc & nghiệp vụ đã chốt
│   └── rules/
│       ├── frontend.md                       # Quy ước Next.js 16, Feature-based, SEO, Leaflet, Socket.IO, ECharts
│       └── backend.md                        # Quy ước Express 5, Prisma BigInt/Tx, Guard, Socket.IO, node-cron
│
├── client/                                   # FRONTEND (Next.js 16 App Router + React 19 + TypeScript + Tailwind v4)
│   ├── public/
│   │   ├── geo/
│   │   │   └── vietnam.geojson               # Dữ liệu bản đồ Choropleth toàn Việt Nam (có Hoàng Sa & Trường Sa)
│   │   ├── icons/                            # SVG marker Leaflet 6 bộ môn, logo VietQR
│   │   └── images/                           # Ảnh mặc định cho cụm sân, shop, sản phẩm, bài SEO
│   │
│   ├── src/
│   │   ├── proxy.ts                          # Next.js 16: điều hướng theo cookie & role (USER / PARTNER / ADMIN)
│   │   │
│   │   ├── app/                              # CHỈ chứa Routing, Layouts, Metadata & SEO files
│   │   │   ├── layout.tsx                    # Root layout (Be Vietnam Pro, JetBrains Mono, 3 Global Providers)
│   │   │   ├── globals.css                   # Tailwind CSS v4 (@import "tailwindcss"; @import "./theme.css";)
│   │   │   ├── theme.css                     # Sinh tự động từ DESIGN.md (UTF-8 không BOM, không sửa tay)
│   │   │   ├── sitemap.ts                    # Sitemap động (Venue, Shop, Product, Category, SeoArticle)
│   │   │   ├── robots.ts                     # robots.txt chuẩn Organic SEO
│   │   │   ├── not-found.tsx                 # Trang 404 toàn cục
│   │   │   ├── error.tsx                     # Error Boundary toàn cục
│   │   │   │
│   │   │   ├── (public)/                     # Giao diện công khai (SSR/SEO)
│   │   │   │   ├── layout.tsx                # Public Layout (TopNavbar + Footer + AiAssistantWidget)
│   │   │   │   ├── page.tsx                  # Trang chủ (tìm sân 6 môn toàn quốc, kèo đang mở, shop, bài SEO)
│   │   │   │   ├── login/page.tsx            # Đăng nhập (hiển thị khóa tạm thời theo lockedUntil)
│   │   │   │   ├── register/page.tsx         # Đăng ký (nhận & lưu mã ReferralLink)
│   │   │   │   ├── san/
│   │   │   │   │   ├── page.tsx              # Tìm sân Split-View Leaflet + GPS & bán kính (kiểu sanbong.vn/ban-do)
│   │   │   │   │   ├── [slug]/page.tsx       # Chi tiết cụm sân, chọn khung giờ & tab VenueProduct
│   │   │   │   │   └── khu-vuc/
│   │   │   │   │       └── [district]/[sport]/page.tsx # Trang Local SEO theo khu vực & 6 bộ môn
│   │   │   │   ├── cua-hang/
│   │   │   │   │   └── [slug]/page.tsx       # Trang chi tiết gian hàng (Shop) & danh sách sản phẩm online
│   │   │   │   ├── keo/
│   │   │   │   │   ├── page.tsx              # Bảng tìm đối thủ 2 đội (lọc sportType, skillLevel, province/district)
│   │   │   │   │   └── [inviteCode]/page.tsx # Phòng kèo 2 đội (nhận đối, chia tỷ lệ Host/Guest & VietQR)
│   │   │   │   ├── shop/
│   │   │   │   │   ├── page.tsx              # Trang chủ Sàn TMĐT dụng cụ (OrderChannel.MARKETPLACE)
│   │   │   │   │   ├── [category]/page.tsx   # Danh mục phân cấp Category (tránh slug cart/checkout/product)
│   │   │   │   │   ├── product/[slug]/page.tsx # Chi tiết Product (SALE_ONLY / RENTAL_ONLY / BOTH)
│   │   │   │   │   ├── cart/page.tsx         # Giỏ hàng DB (Cart.items JSON) gom nhóm theo từng Shop
│   │   │   │   │   └── checkout/page.tsx     # Thanh toán 1 Shop (DELIVERY / PICKUP_AT_VENUE)
│   │   │   │   └── blog/
│   │   │   │       ├── page.tsx              # Danh sách bài viết tư vấn & SEO (SeoArticle)
│   │   │   │       └── [slug]/page.tsx       # Chi tiết SeoArticle Markdown + CTA động + JSON-LD
│   │   │   │
│   │   │   ├── (user)/                       # Khu vực Người dùng (UserRole.USER)
│   │   │   │   └── tai-khoan/
│   │   │   │       ├── layout.tsx            # RoleSidebar tài khoản người dùng
│   │   │   │       ├── page.tsx              # Hồ sơ, sổ địa chỉ (addresses JSON), ví & nạp ví (WALLET_TOPUP)
│   │   │   │       ├── bookings/page.tsx     # Lịch sử đặt sân & danh sách vé QR
│   │   │   │       ├── bookings/[code]/
│   │   │   │       │   ├── page.tsx          # Thanh toán VietQR/Ví (BK...) & hiển thị vé QR (ticketInfo)
│   │   │   │       │   └── dich-vu/page.tsx  # Mua nước / thuê dụng cụ tại sân (OrderChannel.VENUE_PAGE)
│   │   │   │       ├── orders/page.tsx       # Lịch sử đơn mua & thuê dụng cụ (Order)
│   │   │   │       ├── orders/[code]/page.tsx# Chi tiết đơn Order, trạng thái giao nhận & đánh giá OrderItem
│   │   │   │       ├── vouchers/page.tsx     # Ví voucher cá nhân (Voucher.ownerUserId & VoucherRedemption)
│   │   │   │       ├── referral/page.tsx     # Link giới thiệu (ReferralLink) & lịch sử ReferralRecord
│   │   │   │       └── messages/page.tsx     # Hộp thư Chat realtime (VENUE_SUPPORT / SHOP_SUPPORT)
│   │   │   │
│   │   │   ├── (partner)/                    # Khu vực Đối tác Chủ sân & Chủ Shop (UserRole.PARTNER)
│   │   │   │   └── partner/
│   │   │   │       ├── layout.tsx            # RoleSidebar quản trị Partner
│   │   │   │       ├── dashboard/page.tsx    # Doanh thu đặt sân vs đơn hàng VenueProduct/Shop & hoa hồng
│   │   │   │       ├── venues/page.tsx       # Quản lý cụm sân (Venue + VenuePinPicker), sân con (Court) & pricingRules
│   │   │   │       ├── venues/[id]/products/page.tsx # Phân bổ hàng bán/thuê theo ca tại sân (VenueProduct)
│   │   │   │       ├── bookings/page.tsx     # Lịch đặt của cụm sân
│   │   │   │       ├── checkin/page.tsx      # Quét/nhập vé QR check-in (BookingStatus.CHECKED_IN)
│   │   │   │       ├── shop/page.tsx         # Quản lý gian hàng duy nhất của Partner (Shop.ownerId @unique)
│   │   │   │       ├── products/page.tsx     # CRUD danh mục sản phẩm gốc của Shop (Product)
│   │   │   │       ├── orders/page.tsx       # Xử lý đơn hàng (CONFIRMED -> PREPARING -> SHIPPING -> COMPLETED)
│   │   │   │       ├── vouchers/page.tsx     # Tạo & quản lý voucher riêng của Shop (Voucher.shopId)
│   │   │   │       ├── reviews/page.tsx      # Xem đánh giá sân/sản phẩm & gửi phản hồi (partnerReply)
│   │   │   │       └── messages/page.tsx     # Chat hỗ trợ realtime với khách đặt sân & khách mua hàng
│   │   │   │
│   │   │   └── (admin)/                      # Khu vực Quản trị sàn (UserRole.ADMIN)
│   │   │       └── admin/
│   │   │           ├── layout.tsx            # RoleSidebar quản trị Admin
│   │   │           ├── dashboard/page.tsx    # Dashboard BI (7 biểu đồ ECharts + bản đồ mật độ Việt Nam)
│   │   │           ├── users/page.tsx        # Quản lý User (ACTIVE/BANNED, mở khóa lockedUntil, đổi role)
│   │   │           ├── venues/page.tsx       # Duyệt/tạm ngưng cụm sân (APPROVE_VENUE / SUSPEND_VENUE)
│   │   │           ├── shops/page.tsx        # Duyệt/tạm ngưng Shop & chỉnh hoa hồng (UPDATE_COMMISSION)
│   │   │           ├── categories/page.tsx   # Quản lý cây danh mục sản phẩm (Category parent/children)
│   │   │           ├── products/page.tsx     # Kiểm duyệt sản phẩm toàn sàn (ACTIVE / HIDDEN)
│   │   │           ├── orders/page.tsx       # Giám sát toàn bộ đơn hàng trên sàn
│   │   │           ├── reviews/page.tsx      # Kiểm duyệt & ẩn đánh giá vi phạm (HIDE_REVIEW)
│   │   │           ├── vouchers/page.tsx     # Quản lý mã giảm giá toàn sàn
│   │   │           ├── blog/page.tsx         # CRUD bài viết SeoArticle (DRAFT / PUBLISHED / ARCHIVED)
│   │   │           └── security/page.tsx     # Giám sát nhật ký bảo mật (SecurityAuditLog)
│   │   │
│   │   ├── features/                         # NGHIỆP VỤ FRONTEND (Đồng bộ với 8 module của server/)
│   │   │   ├── booking-o2o/                  # Đặt sân thể thao & dịch vụ tại sân
│   │   │   │   ├── components/               # SlotPicker, VenueCard, VenueProductTab, QrTicket, QrScanner, VenueMap, VenuePinPicker
│   │   │   │   ├── services/                 # venue.service.ts, booking.service.ts
│   │   │   │   ├── hooks/                    # useSlotHoldCountdown, useVenueSearch
│   │   │   │   └── schemas/                  # Validate tạo/sửa cụm sân, khung giờ
│   │   │   ├── match-payment/                # Ghép kèo 2 đội, chia tiền & thanh toán VietQR/Ví
│   │   │   │   ├── components/               # MatchCard, JoinMatchBox, SplitShareCard, VietQrBox, WalletTopupModal
│   │   │   │   ├── services/                 # match.service.ts, payment.service.ts
│   │   │   │   ├── hooks/                    # usePaymentPolling
│   │   │   │   └── schemas/                  # Validate tạo kèo & chia tỷ lệ Host/Guest
│   │   │   ├── marketplace/                  # Sàn TMĐT B2C, Shop sân & Cho thuê theo ca
│   │   │   │   ├── components/               # ProductCard, ShopCartGroup, CheckoutForm, CategoryTree
│   │   │   │   ├── services/                 # shop.service.ts, product.service.ts, cart.service.ts, order.service.ts
│   │   │   │   ├── hooks/                    # useCartSync, useMarketplaceFilter
│   │   │   │   └── schemas/                  # Validate địa chỉ giao hàng, tạo Product/VenueProduct
│   │   │   ├── engage-promo/                 # Voucher, Referral, Review & Chat hỗ trợ realtime
│   │   │   │   ├── components/               # VoucherSelector, ReferralBox, ReviewForm, SupportChatBox
│   │   │   │   ├── services/                 # voucher.service.ts, referral.service.ts, review.service.ts, chat.service.ts
│   │   │   │   └── hooks/                    # useChatSocket
│   │   │   ├── ai-assistant/                 # Chatbot AI tư vấn sân & dụng cụ (ChatType.AI_ASSISTANT)
│   │   │   │   ├── components/               # AiAssistantWidget
│   │   │   │   └── services/                 # ai.service.ts
│   │   │   ├── identity/                     # Đăng nhập, Đăng ký, Hồ sơ, Ví & Audit Log Admin
│   │   │   │   ├── components/               # LoginForm, RegisterForm, AddressBook, SecurityLogTable
│   │   │   │   ├── services/                 # auth.service.ts, user.service.ts
│   │   │   │   └── schemas/                  # Validate login, register, địa chỉ
│   │   │   └── seo-analytics/                # Blog SEO & Dashboard BI (ECharts + bản đồ Việt Nam)
│   │   │       ├── components/               # SeoArticleView, VietnamDensityMap, 7 widget charts (ssr: false)
│   │   │       └── services/                 # seo-article.service.ts, analytics.service.ts
│   │   │
│   │   ├── components/                       # UI dùng chung toàn cục (không gắn logic nghiệp vụ)
│   │   │   ├── ui/                           # Button, Input, Modal, Badge, Table, Skeleton
│   │   │   └── layout/                       # TopNavbar đa vai trò, Footer, RoleSidebar
│   │   │
│   │   ├── providers/                        # Client Context & Global Providers
│   │   │   ├── query-provider.tsx            # TanStack Query Provider
│   │   │   ├── tracking-provider.tsx         # Bắt UTM & đẩy 9 EventType vào TrafficEventLog
│   │   │   └── toast-provider.tsx            # Thông báo trạng thái tĩnh (Zero-motion)
│   │   │
│   │   ├── lib/                              # Hạ tầng thuần & Client lõi
│   │   │   ├── api.ts                        # apiFetch (credentials, proxy /api/v1, chuyển tiếp Cookie SSR)
│   │   │   ├── socket.ts                     # Singleton Socket.IO client (withCredentials: true)
│   │   │   ├── upload.ts                     # Helper gọi /api/v1/common/upload
│   │   │   ├── tracking.ts                   # Sinh sessionId & gửi sự kiện tracking
│   │   │   ├── seo.ts                        # Sinh JSON-LD (SportsActivityLocation, Product, Article)
│   │   │   ├── geo.ts                        # Danh mục 63 tỉnh/thành VN, Carto tiles, bounds & Haversine
│   │   │   └── format.ts                     # Định dạng tiền VND (từ chuỗi BigInt), ngày giờ, TimeSlotCategory
│   │   │
│   │   └── types/                            # Interface DTO đồng bộ với openapi.yaml
│   │       ├── api.ts                        # ApiSuccessResponse, ApiErrorResponse, PaginationMeta
│   │       ├── auth.ts
│   │       ├── booking.ts
│   │       ├── match.ts
│   │       ├── shop.ts
│   │       ├── promo.ts
│   │       └── analytics.ts
│   │
│   ├── eslint.config.mjs
│   ├── next.config.ts                        # Rewrites /api/v1, remotePatterns ảnh & HTTP Security Headers
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.example
│
├── server/                                   # BACKEND API (Express 5 Modular + Prisma 7 - 24 bảng)
│   ├── prisma/
│   │   ├── schema.prisma                     # 32 enum, 24 bảng vật lý PostgreSQL
│   │   ├── custom-constraints.sql            # Trigger check_booking_overlap, sync_booking_denorm & CHECK
│   │   ├── migrations/                       # Lịch sử migration PostgreSQL
│   │   ├── COMMAND.md                        # Sổ tay lệnh Prisma 7
│   │   └── README.md                         # Tài liệu chi tiết thiết kế CSDL & query mẫu Dashboard
│   ├── prisma.config.ts                      # Cấu hình Prisma 7 trỏ seed về src/database/seeds/seed.ts
│   ├── test/                                 # Kiểm thử tự động (Chương 7 báo cáo)
│   │   ├── e2e/                              # Luồng đặt sân, ghép kèo, Webhook VietQR, đặt đơn Shop/Venue
│   │   └── security/                         # Test chống trùng giờ, IDOR (ABAC_DENIED), Brute-force, QR
│   ├── src/
│   │   ├── generated/
│   │   │   └── prisma/                       # Mã nguồn Prisma Client sinh tự động (gitignore)
│   │   ├── common/
│   │   │   ├── websocket.ts                  # Socket.IO Server + Redis Pub/Sub Adapter (auth qua cookie HttpOnly)
│   │   │   ├── constants/                    # index.ts, enums.ts, locations.ts (63 tỉnh/thành VN)
│   │   │   ├── errors/                       # AppError, BadRequest, Unauthorized, Forbidden, NotFound, Conflict
│   │   │   ├── helpers/                      # index.ts (Haversine, slug, VietQR, IP), qr.helper.ts (HMAC-SHA256)
│   │   │   ├── logger/                       # Pino Structured Logger
│   │   │   └── service/                      # mail.service.ts (Brevo), storage.service.ts (S3/Supabase)
│   │   ├── config/                           # env.config.ts (Zod 4), mail.config.ts, s3.config.ts
│   │   ├── database/
│   │   │   ├── prisma.ts                     # PrismaClient singleton + pgPool (@prisma/adapter-pg)
│   │   │   ├── redis.ts                      # ioredis client
│   │   │   └── seeds/seed.ts                 # Script sinh dữ liệu mẫu 6 tháng
│   │   ├── middlewares/
│   │   │   ├── rate-limit.middleware.ts      # strictAuthLimiter, otpLimiter, generalApiLimiter
│   │   │   ├── filters/error.filter.ts       # Chuẩn hóa lỗi JSON, bắt 23P01 (overlap) & 23514 (CHECK)
│   │   │   ├── guards/                       # auth.guard.ts, role.guard.ts, abac.guard.ts, vietqr-webhook.guard.ts
│   │   │   ├── interceptors/                 # logger.interceptor.ts, audit-log.interceptor.ts, transform.interceptor.ts
│   │   │   └── pipes/                        # validate.pipe.ts (Zod 4), parse-int.pipe.ts
│   │   ├── modules/                          # 8 cụm module nghiệp vụ
│   │   │   ├── booking-o2o/                  # venue/, court/, booking/, booking-o2o.routes.ts
│   │   │   ├── match-payment/                # team-match/, payment/, match-payment.routes.ts
│   │   │   ├── marketplace/                  # shop/, category/, product/, venue-product/, cart/, order/, marketplace.routes.ts
│   │   │   ├── engage-promo/                 # voucher/, referral/, review/, chat/, notification/, engage-promo.routes.ts
│   │   │   ├── ai/                           # assistant/, ai.routes.ts
│   │   │   ├── identity/                     # auth/, user/, audit/, identity.routes.ts
│   │   │   ├── seo-analytics/                # seo-article/, analytics/, seo-analytics.routes.ts
│   │   │   └── upload/                       # upload.routes.ts
│   │   ├── queues/                           # 5 Cron Job định kỳ chạy bằng node-cron
│   │   │   ├── booking-hold-expiry.queue.ts  # Hủy Booking quá hạn holdExpiresAt 10p & nhả VoucherRedemption
│   │   │   ├── match-auto-cancel.queue.ts    # Chuyển TeamMatch quá matchDeadline sang EXPIRED & hoàn ví
│   │   │   ├── split-share-expiry.queue.ts   # Chuyển SplitPaymentShare quá expiresAt sang FAILED & nhả voucher
│   │   │   ├── cart-abandoned.queue.ts       # Gửi Email nhắc nhở Cart bỏ quên & ghi abandonedReminderSentAt
│   │   │   └── fraud-click-detector.queue.ts # Quét TrafficEventLog gắn cờ isSuspiciousClick
│   │   ├── types/
│   │   │   └── express.d.ts                  # Mở rộng Request.user & Request.rawBody
│   │   ├── app.ts                            # Khởi tạo Express, Helmet, CORS credentials, Cookie, 8 routers
│   │   └── server.ts                         # HTTP Server, Socket.IO, Cron bootstrap, BigInt JSON & Graceful Shutdown
│   ├── eslint.config.mjs
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.example
│
├── README.md                                 # Hướng dẫn cài đặt, chạy dev, biến môi trường & kiến trúc
├── AGENTS.md                                 # Hiến pháp gốc cho AI coding agent
├── openapi.yaml                              # Đặc tả REST API giữa client/ và server/
├── CONTRIBUTING.md                           # Quy ước Git/PR của nhóm
└── .gitignore