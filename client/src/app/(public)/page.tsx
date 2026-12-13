import Link from 'next/link'

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8">
      <section className="rounded-lg bg-surface p-6">
        <h1 className="text-h2 font-bold text-primary md:text-h1">
          Đặt sân thể thao và mua sắm dụng cụ toàn quốc
        </h1>
        <p className="mt-2 max-w-3xl text-body text-secondary">
          Tìm cụm sân theo bán kính gần bạn, ghép kèo chia tiền qua VietQR và đặt sẵn vợt, bóng,
          nước uống đi kèm ca chơi.
        </p>
        <div className="mt-6 flex flex-wrap gap-4">
          <Link
            href="/san"
            className="inline-flex h-11 items-center justify-center rounded-md bg-booking px-4 text-body-bold font-bold text-on-brand hover:bg-booking-hover"
          >
            Tìm sân ngay
          </Link>
          <Link
            href="/shop"
            className="inline-flex h-11 items-center justify-center rounded-md bg-shop px-4 text-body-bold font-bold text-on-brand hover:bg-shop-hover"
          >
            Khám phá cửa hàng
          </Link>
          <Link
            href="/keo"
            className="inline-flex h-11 items-center justify-center rounded-md bg-surface-muted px-4 text-body-bold font-bold text-primary hover:bg-surface-muted-hover"
          >
            Xem kèo đang mở
          </Link>
        </div>
        <p className="mt-2 text-micro text-secondary">
          Hỗ trợ 6 bộ môn tại 63 tỉnh, thành phố trên toàn quốc.
        </p>
      </section>
    </main>
  )
}
