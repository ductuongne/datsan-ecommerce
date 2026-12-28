import Link from 'next/link'

export function Footer() {
  return (
    <footer className="mt-8 bg-surface py-8">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-2">
          <p className="text-body-bold font-bold text-primary">DatSanVN</p>
          <p className="text-micro text-secondary">
            Nền tảng đặt sân thể thao O2O, ghép kèo chia tiền VietQR và sàn dụng cụ toàn quốc.
          </p>
          <p className="text-micro text-secondary">Phủ sóng 34 tỉnh, thành phố Việt Nam.</p>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-label font-bold text-primary">Đặt sân & Ghép kèo</p>
          <Link href="/san" className="text-micro text-secondary hover:text-primary">
            Tìm sân trên bản đồ
          </Link>
          <Link href="/keo" className="text-micro text-secondary hover:text-primary">
            Bảng kèo đang mở
          </Link>
          <Link href="/blog" className="text-micro text-secondary hover:text-primary">
            Cẩm nang thể thao
          </Link>
          <Link
            href="/xac-thuc-chung-tu"
            className="text-micro text-secondary hover:text-primary"
          >
            Xác thực chứng từ PDF
          </Link>
          <a
            href="/blog/rss.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="text-micro text-secondary hover:text-primary"
          >
            RSS Cẩm nang (XML)
          </a>
          <Link
            href="/chinh-sach-bao-mat"
            className="text-micro text-secondary hover:text-primary"
          >
            Chính sách bảo mật
          </Link>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-label font-bold text-primary">Sàn dụng cụ</p>
          <Link href="/shop" className="text-micro text-secondary hover:text-primary">
            Tất cả sản phẩm
          </Link>
          <Link href="/shop/cart" className="text-micro text-secondary hover:text-primary">
            Giỏ hàng của bạn
          </Link>
          <Link href="/tai-khoan/orders" className="text-micro text-secondary hover:text-primary">
            Tra cứu đơn hàng
          </Link>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-label font-bold text-primary">Khu vực quản trị</p>
          <Link href="/tai-khoan" className="text-micro text-secondary hover:text-primary">
            Tài khoản người dùng
          </Link>
          <Link href="/partner/dashboard" className="text-micro text-secondary hover:text-primary">
            Cổng Đối tác (Partner)
          </Link>
          <Link href="/admin/dashboard" className="text-micro text-secondary hover:text-primary">
            Cổng Quản trị (Admin)
          </Link>
        </div>
      </div>
    </footer>
  )
}
