import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { Badge, getButtonClassName } from '@/components/ui'
import { buildBreadcrumbJsonLd, serializeJsonLd, SITE_URL } from '@/lib/seo'

export const metadata: Metadata = {
  title: 'Chính sách bảo mật & Bảo vệ dữ liệu cá nhân',
  description:
    'Thông tin minh bạch về mục đích thu thập, sử dụng dữ liệu vị trí GPS, cookie phiên và quyền của chủ thể dữ liệu theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15.',
  alternates: {
    canonical: `${SITE_URL}/chinh-sach-bao-mat`,
  },
}

const POLICY_SECTIONS = [
  {
    title: '1. Dữ liệu cá nhân được thu thập và mục đích sử dụng',
    items: [
      'Thông tin tài khoản và liên hệ (họ tên, email, số điện thoại, sổ địa chỉ): phục vụ đăng ký xác thực OTP, tạo vé đặt sân QR, giao hàng dụng cụ và hỗ trợ khách hàng.',
      'Dữ liệu vị trí GPS: chỉ được truy cập khi bạn chủ động bấm tính năng "Gần tôi" hoặc lọc theo bán kính trên bản đồ tìm sân và chọn Đồng ý. Tọa độ dùng để tính khoảng cách đến các cụm sân gần bạn và lọc sân theo bán kính.',
      'Địa chỉ IP định vị sơ bộ: khi bạn mở trang chủ hoặc bản đồ tìm sân trước khi bật GPS, máy chủ có thể tra cứu tỉnh/thành gần đúng từ địa chỉ IP qua dịch vụ bên thứ ba (ipwho.is, lưu bộ nhớ đệm tối đa 24 giờ) để gợi ý khu vực phù hợp.',
      'Cookie kỹ thuật (access_token, refresh_token, csrf_token): phục vụ duy trì phiên đăng nhập an toàn (HttpOnly) và bảo vệ chống giả mạo yêu cầu CSRF.',
      'Nhật ký giao dịch và an toàn hệ thống: phục vụ đối soát thanh toán VietQR/Ví nội bộ, phát hiện truy cập trái phép và phòng chống gian lận click ảo.',
    ],
  },
  {
    title: '2. Nguyên tắc xin quyền truy cập GPS (Permission Design)',
    items: [
      'Hệ thống luôn giải thích rõ mục đích trước khi kích hoạt yêu cầu định vị của trình duyệt.',
      'Bạn hoàn toàn có quyền chọn "Không đồng ý". Khi từ chối, tính năng định vị GPS sẽ không được thực thi; bạn vẫn có thể chọn Tỉnh/Thành phố, nhập tên quận hoặc kéo bản đồ thủ công để tìm và đặt sân bình thường.',
      'Bạn có thể thu hồi quyền vị trí bất kỳ lúc nào trong phần Cài đặt quyền trang web của trình duyệt hoặc bật/tắt trực tiếp tại trang Tài khoản (/tai-khoan).',
    ],
  },
  {
    title: '3. Quyền của chủ thể dữ liệu (Luật 91/2025/QH15)',
    items: [
      'Quyền được biết và đồng ý hoặc từ chối trước khi hệ thống xử lý dữ liệu vị trí cá nhân.',
      'Quyền truy cập, xem lại và tự chỉnh sửa thông tin hồ sơ, sổ địa chỉ giao hàng trực tiếp tại trang Tài khoản.',
      'Quyền yêu cầu hạn chế xử lý, cung cấp hoặc xóa dữ liệu cá nhân thông qua kênh hỗ trợ của nền tảng (trừ dữ liệu giao dịch bắt buộc lưu trữ theo quy định kế toán và đối soát thanh toán).',
      'Bạn có thể chủ động bật hoặc tắt quyền sử dụng vị trí GPS, email nhắc giỏ hàng bỏ quên và ghi nhận hành vi duyệt trang bất kỳ lúc nào trong mục Quyền riêng tư & Đồng ý chính sách tại /tai-khoan.',
    ],
  },
  {
    title: '4. Biện pháp bảo vệ kỹ thuật và thời hạn lưu trữ',
    items: [
      'Mật khẩu được băm bằng thuật toán bcrypt; phiên đăng nhập sử dụng JWT trong cookie HttpOnly kết hợp cơ chế thu hồi tức thì qua Redis.',
      'Vé đặt sân và hóa đơn điện tử PDF được ký xác thực toàn vẹn bằng HMAC-SHA256; mọi truy cập trái quyền (ABAC) đều bị chặn và ghi nhận.',
      'Dữ liệu tài khoản được lưu trữ trong thời gian tài khoản còn hoạt động; mã OTP hết hạn tự động sau 10 phút và giao dịch được bảo vệ chống trùng lặp.',
    ],
  },
] as const

export default function PrivacyPolicyPage() {
  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: 'Chính sách bảo mật', path: '/chinh-sach-bao-mat' },
  ])

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbLd) }}
      />

      <div>
        <Link
          href="/"
          className="inline-flex h-11 items-center gap-1.5 text-label font-bold text-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          <span>Quay lại trang chủ</span>
        </Link>
      </div>

      <article className="flex flex-col gap-6 rounded-lg bg-surface p-4 sm:p-6">
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="success"
              icon={<ShieldCheck className="h-4 w-4" strokeWidth={1.75} />}
            >
              Luật BVDLCN 91/2025/QH15
            </Badge>
            <span className="font-mono text-micro tabular-nums text-secondary">
              Cập nhật: 28/12/2026
            </span>
          </div>
          <h1 className="text-h2 font-bold text-primary sm:text-h1">
            Chính sách bảo mật &amp; Quyền riêng tư DatSanVN
          </h1>
          <p className="text-body text-secondary">
            DatSanVN cam kết thu thập và xử lý dữ liệu cá nhân minh bạch, đúng mục
            đích cung cấp dịch vụ đặt sân thể thao O2O, ghép kèo chia tiền VietQR và
            mua thuê dụng cụ thể thao.
          </p>
        </header>

        <div className="flex flex-col gap-4">
          {POLICY_SECTIONS.map((section) => (
            <section
              key={section.title}
              className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4 sm:p-5"
            >
              <h2 className="text-h2 font-bold text-primary">{section.title}</h2>
              <ul className="flex list-disc flex-col gap-2 pl-5 text-body text-primary">
                {section.items.map((item) => (
                  <li key={item} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-booking-soft p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-micro font-bold text-booking">
            Cần kiểm tra chứng từ PDF hoặc quay lại tìm sân theo khu vực thủ công?
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              href="/san"
              className={getButtonClassName({
                variant: 'booking',
                className: 'w-full sm:w-auto',
              })}
            >
              Mở bản đồ sân
            </Link>
            <Link
              href="/xac-thuc-chung-tu"
              className={getButtonClassName({
                variant: 'secondary',
                className: 'w-full sm:w-auto',
              })}
            >
              Xác thực chứng từ
            </Link>
          </div>
        </div>
      </article>
    </main>
  )
}
