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
          <p className="text-micro text-secondary">Phủ sóng 63 tỉnh, thành phố Việt Nam.</p>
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

      {process.env.NODE_ENV === 'development' ? (
        <div className="mx-auto mt-6 flex max-w-7xl flex-wrap items-center gap-3 px-4 pt-4 text-micro text-secondary">
          <span className="font-bold text-primary">Dev Quick Links:</span>
          <Link href="/ui-preview" className="hover:text-booking hover:underline">
            UI Preview
          </Link>
          <Link href="/san" className="hover:text-booking hover:underline">
            /san
          </Link>
          <Link href="/shop" className="hover:text-shop hover:underline">
            /shop
          </Link>
          <Link href="/tai-khoan" className="hover:text-booking hover:underline">
            /tai-khoan
          </Link>
          <Link href="/partner/dashboard" className="hover:text-booking hover:underline">
            /partner/dashboard
          </Link>
          <Link href="/admin/dashboard" className="hover:text-booking hover:underline">
            /admin/dashboard
          </Link>
        </div>
      ) : null}
    </footer>
  )
}
