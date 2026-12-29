import Link from 'next/link'

const POPULAR_AREA_LINKS = [
  { href: '/san/khu-vuc/quan-7/football', label: 'Sân bóng đá Quận 7' },
  { href: '/san/khu-vuc/tp-thu-duc/badminton', label: 'Sân cầu lông TP. Thủ Đức' },
  { href: '/san/khu-vuc/quan-cau-giay/pickleball', label: 'Sân Pickleball Cầu Giấy' },
  { href: '/san/khu-vuc/quan-hai-chau/football', label: 'Sân bóng đá Hải Châu' },
] as const

export function Footer() {
  return (
    <footer className="mt-8 bg-surface py-8">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="flex flex-col gap-1">
          <p className="text-body-bold font-bold text-primary">DatSanVN</p>
          <p className="text-micro text-secondary">
            Nền tảng đặt sân thể thao O2O, ghép kèo chia tiền VietQR và sàn dụng cụ toàn quốc.
          </p>
          <p className="text-micro text-secondary">Phủ sóng 34 tỉnh, thành phố Việt Nam.</p>
        </div>

        <div className="flex flex-col">
          <p className="mb-1 text-label font-bold text-primary">Đặt sân &amp; Ghép kèo</p>
          <Link href="/san" className="inline-flex min-h-11 items-center text-micro text-secondary hover:text-primary">
            Tìm sân trên bản đồ
          </Link>
          <Link href="/keo" className="inline-flex min-h-11 items-center text-micro text-secondary hover:text-primary">
            Bảng kèo đang mở
          </Link>
          <Link href="/blog" className="inline-flex min-h-11 items-center text-micro text-secondary hover:text-primary">
            Cẩm nang thể thao
          </Link>
          <a
            href="/blog/rss.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center text-micro text-secondary hover:text-primary"
          >
            RSS Cẩm nang (XML)
          </a>
          <Link href="/chinh-sach-bao-mat" className="inline-flex min-h-11 items-center text-micro text-secondary hover:text-primary">
            Chính sách bảo mật
          </Link>
        </div>

        <div className="flex flex-col">
          <p className="mb-1 text-label font-bold text-primary">Khu vực nổi bật</p>
          {POPULAR_AREA_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex min-h-11 items-center text-micro text-secondary hover:text-primary"
            >
              {item.label}
            </Link>
          ))}
        </div>

        <div className="flex flex-col">
          <p className="mb-1 text-label font-bold text-primary">Sàn dụng cụ</p>
          <Link href="/shop" className="inline-flex min-h-11 items-center text-micro text-secondary hover:text-primary">
            Tất cả sản phẩm
          </Link>
          <Link href="/shop/cart" className="inline-flex min-h-11 items-center text-micro text-secondary hover:text-primary">
            Giỏ hàng của bạn
          </Link>
          <Link href="/tai-khoan/orders" className="inline-flex min-h-11 items-center text-micro text-secondary hover:text-primary">
            Tra cứu đơn hàng
          </Link>
        </div>

        <div className="flex flex-col">
          <p className="mb-1 text-label font-bold text-primary">Khu vực quản trị</p>
          <Link href="/tai-khoan" className="inline-flex min-h-11 items-center text-micro text-secondary hover:text-primary">
            Tài khoản người dùng
          </Link>
          <Link href="/partner/dashboard" className="inline-flex min-h-11 items-center text-micro text-secondary hover:text-primary">
            Cổng Đối tác (Partner)
          </Link>
          <Link href="/admin/dashboard" className="inline-flex min-h-11 items-center text-micro text-secondary hover:text-primary">
            Cổng Quản trị (Admin)
          </Link>
        </div>
      </div>
    </footer>
  )
}
