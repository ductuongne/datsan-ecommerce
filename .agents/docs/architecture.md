datsan-ecommerce/
├── .agents/                                  # Ngữ cảnh & quy tắc dành riêng cho AI coding agent
│   ├── plan-summary.md                       # Tổng quan nghiệp vụ, 24 bảng Prisma & lộ trình 4 tuần
│   ├── docs/
│   │   ├── progress.md                       # Tiến độ thực hiện theo từng phân hệ
│   │   └── decisions.md                      # Các quyết định kiến trúc & nghiệp vụ đã chốt
│   └── rules/
│       ├── frontend.md                       # Quy ước Next.js 16, Feature-based, SEO, Leaflet, ECharts
│       └── backend.md                        # Quy ước Modular Backend, Prisma BigInt/Tx, Guard, Queue
│
├── client/                                   # FRONTEND (Next.js 16 App Router + TypeScript + Tailwind v4)
│   ├── public/
│   │   ├── geo/
│   │   │   └── hcmc-districts.geojson        # Dữ liệu bản đồ Choropleth quận TP.HCM
│   │   ├── icons/                            # Marker Leaflet, icon 6 bộ môn, logo VietQR
│   │   └── images/                           # Ảnh mặc định cho cụm sân, shop, sản phẩm, bài SEO
│   │
│   ├── src/
│   │   ├── proxy.ts                          # Next.js 16: chặn request & kiểm tra role (USER / PARTNER / ADMIN)
│   │   │
│   │   ├── app/                              # CHỈ chứa Routing, Layouts, Metadata & SEO files
│   │   │   ├── layout.tsx                    # Root layout (Be Vietnam Pro, JetBrains Mono, Providers)
│   │   │   ├── globals.css                   # Tailwind CSS v4 (@import "tailwindcss"; @import "./theme.css";)
│   │   │   ├── theme.css                     # Sinh tự động từ DESIGN.md (không sửa tay)
│   │   │   ├── sitemap.ts                    # Sitemap động (Venue, Shop, Product, Category, SeoArticle)
│   │   │   ├── robots.ts                     # robots.txt chuẩn Organic SEO
│   │   │   ├── not-found.tsx                 # Trang 404 toàn cục
│   │   │   ├── error.tsx                     # Error Boundary toàn cục
│   │   │   │
│   │   │   ├── (public)/                     # Giao diện công khai (SSR/SEO)
│   │   │   │   ├── layout.tsx                # Public Layout (TopNavbar + Footer + AiAssistantWidget)
│   │   │   │   ├── page.tsx                  # Trang chủ (tìm sân 6 môn, kèo đang mở, shop, bài SEO)
│   │   │   │   ├── login/page.tsx            # Đăng nhập (hiển thị khóa tạm thời theo lockedUntil)
│   │   │   │   ├── register/page.tsx         # Đăng ký (nhận & lưu mã ReferralLink)
│   │   │   │   ├── san/
│   │   │   │   │   ├── page.tsx              # Tìm sân theo bản đồ Leaflet & bán kính
│   │   │   │   │   ├── [slug]/page.tsx       # Chi tiết cụm sân, chọn khung giờ & tab VenueProduct
│   │   │   │   │   └── [district]/[sport]/page.tsx # Trang Local SEO theo quận & 6 bộ môn (SportType)
│   │   │   │   ├── keo/
│   │   │   │   │   ├── page.tsx              # Bảng tìm đối thủ 2 đội (lọc sportType, skillLevel, district)
│   │   │   │   │   └── [inviteCode]/page.tsx # Phòng kèo 2 đội (nhận đối, chia tỷ lệ Host/Guest & VietQR)
│   │   │   │   ├── shop/
│   │   │   │   │   ├── page.tsx              # Trang chủ Sàn TMĐT dụng cụ (OrderChannel.MARKETPLACE)
│   │   │   │   │   ├── [category]/page.tsx   # Danh mục phân cấp Category (tránh slug cart/checkout)
│   │   │   │   │   ├── product/[slug]/page.tsx # Chi tiết Product (SALE_ONLY / RENTAL_ONLY / BOTH)
│   │   │   │   │   ├── cart/page.tsx         # Giỏ hàng DB (Cart.items JSON) gom nhóm theo từng Shop
│   │   │   │   │   └── checkout/page.tsx     # Thanh toán 1 Shop (DELIVERY / PICKUP_AT_VENUE)
│   │   │   │   └── blog/
│   │   │   │       ├── page.tsx              # Danh sách bài viết tư vấn & SEO (SeoArticle)
│   │   │   │       └── [slug]/page.tsx       # Chi tiết SeoArticle Markdown + CTA động + JSON-LD
│   │   │   │
│   │   │   ├── (user)/                       # Khu vực Người dùng (UserRole.USER)
│   │   │   │   └── tai-khoan/
│   │   │   │       ├── layout.tsx            # Sidebar tài khoản người dùng
│   │   │   │       ├── page.tsx              # Hồ sơ, sổ địa chỉ (addresses JSON), ví & nạp ví (WALLET_TOPUP)
│   │   │   │       ├── bookings/page.tsx     # Lịch sử đặt sân & danh sách vé QR
│   │   │   │       ├── bookings/[code]/
│   │   │   │       │   ├── page.tsx          # Thanh toán VietQR/Ví (BK...) & hiển thị vé QR (ticketInfo)
│   │   │   │       │   └── dich-vu/page.tsx  # Mua nước / thuê dụng cụ tại sân (OrderChannel.VENUE_PAGE)
│   │   │   │       ├── orders/page.tsx       # Lịch sử đơn mua & thuê dụng cụ (Order)
│   │   │   │       ├── orders/[code]/page.tsx# Chi tiết đơn Order, trạng thái giao nhận & đánh giá OrderItem
│   │   │   │       ├── vouchers/page.tsx     # Ví voucher cá nhân (Voucher.ownerUserId & VoucherRedemption)
│   │   │   │       ├── referral/page.tsx     # Link giới thiệu (ReferralLink) & lịch sử ReferralRecord
│   │   │   │       └── messages/page.tsx     # Hộp thư Chat (VENUE_SUPPORT / SHOP_SUPPORT)
│   │   │   │
│   │   │   ├── (partner)/                    # Khu vực Đối tác Chủ sân & Chủ Shop (UserRole.PARTNER)
│   │   │   │   └── partner/
│   │   │   │       ├── layout.tsx            # Sidebar quản trị Partner
│   │   │   │       ├── dashboard/page.tsx    # Doanh thu đặt sân vs đơn hàng VenueProduct/Shop & hoa hồng
│   │   │   │       ├── venues/page.tsx       # Quản lý cụm sân (Venue), sân con (Court) & pricingRules
│   │   │   │       ├── venues/[id]/products/page.tsx # Phân bổ hàng bán/thuê theo ca tại sân (VenueProduct)
│   │   │   │       ├── bookings/page.tsx     # Lịch đặt của cụm sân
│   │   │   │       ├── checkin/page.tsx      # Quét/nhập vé QR check-in (BookingStatus.CHECKED_IN)
│   │   │   │       ├── shop/page.tsx         # Quản lý gian hàng duy nhất của Partner (Shop.ownerId @unique)
│   │   │   │       ├── products/page.tsx     # CRUD danh mục sản phẩm gốc của Shop (Product)
│   │   │   │       ├── orders/page.tsx       # Xử lý đơn hàng (CONFIRMED -> PREPARING -> SHIPPING -> COMPLETED)
│   │   │   │       ├── vouchers/page.tsx     # Tạo & quản lý voucher riêng của Shop (Voucher.shopId)
│   │   │   │       ├── reviews/page.tsx      # Xem đánh giá sân/sản phẩm & gửi phản hồi (partnerReply)
│   │   │   │       └── messages/page.tsx     # Chat hỗ trợ khách đặt sân & khách mua hàng
│   │   │   │
│   │   │   └── (admin)/                      # Khu vực Quản trị sàn (UserRole.ADMIN)
│   │   │       └── admin/
│   │   │           ├── layout.tsx            # Sidebar quản trị Admin
│   │   │           ├── dashboard/page.tsx    # Dashboard BI (7 biểu đồ ECharts + bản đồ Choropleth)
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
│   │   ├── features/                         # NGHIỆP VỤ FRONTEND (Đồng bộ 1–1 với 8 module của server/)
│   │   │   ├── booking-o2o/                  # Đặt sân thể thao & dịch vụ tại sân
│   │   │   │   ├── components/               # SlotPicker, VenueCard, VenueProductTab, QrTicket, QrScanner, VenueMap
│   │   │   │   ├── services/                 # venue.service.ts, booking.service.ts
│   │   │   │   ├── hooks/                    # useSlotHoldCountdown, useVenueSearch
│   │   │   │   └── schemas/                  # Validate tạo/sửa cụm sân, khung giờ
│   │   │   │
│   │   │   ├── match-payment/                # Ghép kèo 2 đội, chia tiền & thanh toán VietQR/Ví
│   │   │   │   ├── components/               # MatchCard, JoinMatchBox, SplitShareCard, VietQrBox, WalletTopupModal
│   │   │   │   ├── services/                 # match.service.ts, payment.service.ts
│   │   │   │   ├── hooks/                    # usePaymentPolling (đối soát VietQR real-time)
│   │   │   │   └── schemas/                  # Validate tạo kèo & chia tỷ lệ Host/Guest
│   │   │   │
│   │   │   ├── marketplace/                  # Sàn TMĐT B2C, Shop sân & Cho thuê theo ca
│   │   │   │   ├── components/               # ProductCard, ShopCartGroup, CheckoutForm, CategoryTree
│   │   │   │   ├── services/                 # shop.service.ts, product.service.ts, cart.service.ts, order.service.ts
│   │   │   │   ├── hooks/                    # useCartSync, useMarketplaceFilter
│   │   │   │   └── schemas/                  # Validate địa chỉ giao hàng, tạo Product/VenueProduct
│   │   │   │
│   │   │   ├── engage-promo/                 # Voucher, Referral, Review & Chat hỗ trợ
│   │   │   │   ├── components/               # VoucherSelector, ReferralBox, ReviewForm, SupportChatBox
│   │   │   │   ├── services/                 # voucher.service.ts, referral.service.ts, review.service.ts, chat.service.ts
│   │   │   │   └── hooks/                    # useChatPolling
│   │   │   │
│   │   │   ├── ai-assistant/                 # Chatbot AI tư vấn sân & dụng cụ (ChatType.AI_ASSISTANT)
│   │   │   │   ├── components/               # AiAssistantWidget
│   │   │   │   └── services/                 # ai.service.ts
│   │   │   │
│   │   │   ├── identity/                     # Đăng nhập, Đăng ký, Hồ sơ, Ví & Audit Log Admin
│   │   │   │   ├── components/               # LoginForm, RegisterForm, AddressBook, SecurityLogTable
│   │   │   │   ├── services/                 # auth.service.ts, user.service.ts
│   │   │   │   └── schemas/                  # Validate login, register, địa chỉ
│   │   │   │
│   │   │   └── seo-analytics/                # Blog SEO & Dashboard BI (ECharts + Choropleth)
│   │   │       ├── components/               # SeoArticleView, DistrictChoroplethMap, 7 widget charts (ssr: false)
│   │   │       └── services/                 # seo-article.service.ts, analytics.service.ts
│   │   │
│   │   ├── components/                       # UI dùng chung toàn cục (không gắn logic nghiệp vụ)
│   │   │   ├── ui/                           # Button, Input, Modal, Badge, Table, Skeleton
│   │   │   └── layout/                       # TopNavbar đa vai trò, Footer, RoleSidebar
│   │   │
│   │   ├── providers/                        # Client Context & Global Providers
│   │   │   ├── query-provider.tsx            # TanStack Query Provider (cache & polling)
│   │   │   ├── tracking-provider.tsx         # Bắt UTM & đẩy 9 EventType vào TrafficEventLog
│   │   │   └── toast-provider.tsx            # Thông báo trạng thái thao tác
│   │   │
│   │   ├── lib/                              # Hạ tầng thuần & HTTP Client lõi
│   │   │   ├── api.ts                        # Fetch wrapper (credentials, chuyển tiếp Cookie SSR, parse lỗi)
│   │   │   ├── upload.ts                     # Helper gọi endpoint upload ảnh dùng chung
│   │   │   ├── tracking.ts                   # Sinh sessionId & gửi sự kiện tracking
│   │   │   ├── seo.ts                        # Sinh JSON-LD (SportsActivityLocation, Product, Article)
│   │   │   ├── geo.ts                        # Tính khoảng cách Haversine & chuẩn hóa quận TP.HCM
│   │   │   └── format.ts                     # Định dạng tiền VND (từ chuỗi BigInt), ngày giờ, TimeSlotCategory
│   │   │
│   │   └── types/                            # Interface DTO đồng bộ với openapi.yaml
│   │       ├── api.ts                        # ApiResponse, ApiError, PaginationMeta
│   │       ├── auth.ts
│   │       ├── booking.ts
│   │       ├── match.ts
│   │       ├── shop.ts
│   │       ├── promo.ts
│   │       └── analytics.ts
│   │
│   ├── next.config.ts                        # HTTP Security Headers & cấu hình domain ảnh
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.example
│
├── server/                                   # BACKEND API (Modular Architecture + Prisma 24 bảng)
│   ├── prisma/
│   │   ├── schema.prisma                     # Định nghĩa 24 bảng vật lý PostgreSQL (generator prisma-client)
│   │   ├── extra.sql                         # Trigger chống chồng giờ Booking & Index bổ sung
│   │   ├── migrations/                       # Lịch sử migration PostgreSQL
│   │   └── README.md                         # Hướng dẫn migrate, chạy extra.sql & seed
│   ├── prisma.config.ts                      # Cấu hình Prisma trỏ seed về src/database/seeds/
│   ├── test/                                 # Kiểm thử tự động (Chương 7 báo cáo)
│   │   ├── e2e/                              # Luồng đặt sân, ghép kèo, Webhook VietQR, đặt đơn Shop/Venue
│   │   └── security/                         # Test chống trùng giờ, IDOR (ABAC_DENIED), Brute-force, QR
│   ├── src/
│   │   ├── generated/
│   │   │   └── prisma/                       # Mã nguồn Prisma Client sinh tự động (output trong schema)
│   │   ├── common/
│   │   │   ├── constants/                    # Roles, Prefix mã (BK, SH, SP, TM), danh sách quận TP.HCM
│   │   │   ├── errors/                       # Custom Exceptions (SlotConflict, OutOfStock, AccountLocked...)
│   │   │   ├── helpers/                      # Geo (Bounding Box + Haversine), HMAC QR, BigInt serializer
│   │   │   ├── logger/                       # Structured Logger
│   │   │   └── service/                      # PrismaService (Singleton) & Transaction Runner
│   │   ├── config/                           # Validate biến môi trường (.env)
│   │   ├── database/
│   │   │   └── seeds/                        # Script sinh dữ liệu mẫu 6 tháng (~20–25MB)
│   │   ├── middlewares/
│   │   │   ├── filters/                      # Global Exception Filter chuẩn hóa JSON lỗi
│   │   │   ├── guards/                       # JwtAuthGuard, RolesGuard, ThrottlerGuard, VietQrWebhookGuard
│   │   │   ├── interceptors/                 # LoggingInterceptor, AuditLogInterceptor
│   │   │   └── pipes/                        # ValidationPipe (Zod / class-validator)
│   │   ├── modules/                          # 8 cụm module nghiệp vụ
│   │   │   ├── booking-o2o/                  # Đặt sân thể thao B2B2C + O2O
│   │   │   │   ├── venue/                    # Tìm sân bán kính, duyệt/tạm ngưng cụm sân, seoMetadata
│   │   │   │   ├── court/                    # Sân con & tính giá theo pricingRules (OFF_PEAK/STANDARD/PEAK_HOUR)
│   │   │   │   └── booking/                  # Giữ chỗ 10p (PENDING_HOLD + holdExpiresAt), hoa hồng, check-in QR
│   │   │   ├── match-payment/                # Ghép kèo 2 đội, Chia tiền & Thanh toán
│   │   │   │   ├── team-match/               # TeamMatch (HOST_TEAM/GUEST_TEAM), SplitPaymentShare
│   │   │   │   └── payment/                  # VietQR, Webhook đối soát, Ví nội bộ (WALLET_TOPUP/DEDUCT/REFUND)
│   │   │   ├── marketplace/                  # Sàn TMĐT B2C, Shop sân & Cho thuê theo ca
│   │   │   │   ├── shop/                     # Gian hàng 1–1 của PARTNER, duyệt shop & commissionRate
│   │   │   │   ├── category/                 # Cây danh mục Category (parentId)
│   │   │   │   ├── product/                  # Product (SALE_ONLY/RENTAL_ONLY/BOTH) & VenueProduct (rentalSlots)
│   │   │   │   ├── cart/                     # Giỏ hàng DB (Cart: userId/sessionId + items JSON)
│   │   │   │   └── order/                    # Order & OrderItem (kênh VENUE_PAGE & MARKETPLACE, DELIVERY/PICKUP)
│   │   │   ├── engage-promo/                 # Tương tác, Khuyến mãi, Giới thiệu & Email Marketing
│   │   │   │   ├── voucher/                  # Validate điều kiện, optimistic lock (version) & VoucherRedemption
│   │   │   │   ├── referral/                 # ReferralLink (clickCount) & ReferralRecord (REWARDED)
│   │   │   │   ├── review/                   # Review (Booking/OrderItem), partnerReply & ẩn vi phạm (isHidden)
│   │   │   │   ├── chat/                     # Chat (VENUE_SUPPORT/SHOP_SUPPORT/AI_ASSISTANT) & Message
│   │   │   │   └── notification/             # Gửi Email Marketing nhắc bỏ giỏ hàng & thông báo đơn
│   │   │   ├── ai/                           # Dịch vụ thông minh (AI Assistant)
│   │   │   │   └── assistant/                # Chatbot tư vấn sân/dụng cụ, lưu Message (SenderType.AI_BOT)
│   │   │   ├── identity/                     # Định danh, Phân quyền & Bảo mật
│   │   │   │   ├── auth/                     # Login, Register, tokenVersion, khóa brute-force (lockedUntil)
│   │   │   │   ├── user/                     # Quản lý User (ACTIVE/BANNED), addresses JSON, walletBalance
│   │   │   │   └── audit/                    # Ghi & truy vấn 14 SecurityActionType vào SecurityAuditLog
│   │   │   ├── seo-analytics/                # Nội dung SEO & Phân tích BI
│   │   │   │   ├── seo-article/              # SeoArticle Markdown + Sanitize HTML + CTA động
│   │   │   │   └── analytics/                # Thu thập 9 EventType (TrafficEventLog) & 7 biểu đồ BI
│   │   │   └── upload/                       # Upload & tối ưu ảnh cụm sân, sản phẩm, đánh giá, bài viết
│   │   ├── queues/                           # Tác vụ nền tự động (Cron / BullMQ)
│   │   │   ├── booking-hold-expiry.queue.ts  # Hủy Booking quá hạn holdExpiresAt 10p & nhả VoucherRedemption
│   │   │   ├── match-auto-cancel.queue.ts    # Chuyển TeamMatch quá matchDeadline sang EXPIRED & hoàn ví
│   │   │   ├── split-share-expiry.queue.ts   # Chuyển SplitPaymentShare quá expiresAt sang FAILED & nhả voucher
│   │   │   ├── cart-abandoned.queue.ts       # Gửi Email nhắc nhở Cart bỏ quên & ghi abandonedReminderSentAt
│   │   │   └── fraud-click-detector.queue.ts # Quét TrafficEventLog gắn cờ isSuspiciousClick
│   │   ├── types/                            # Interface, Request user payload
│   │   ├── app.module.ts
│   │   └── main.ts                           # Khởi tạo server, bật Helmet, CORS credentials, BigInt JSON fix
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.example
│
├── README.md                                 # Hướng dẫn cài đặt, chạy dev, biến môi trường & kiến trúc
├── AGENTS.md                                 # Hiến pháp gốc cho AI coding agent
├── DESIGN.md                                 # Design System chuẩn google-labs-code/design.md
├── openapi.yaml                              # Đặc tả REST API giữa client/ và server/
├── CONTRIBUTING.md                           # Quy ước Git/PR nhóm 2 người
├── .env.example
└── .gitignore