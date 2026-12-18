import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-[28rem] rounded-lg bg-surface p-6 text-center">
        <h1 className="text-h2 font-bold text-primary">Không tìm thấy trang</h1>
        <p className="mt-2 text-body text-secondary">
          Đường dẫn bạn truy cập không tồn tại hoặc đã được thay đổi.
        </p>
        <div className="mt-6">
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center rounded-md bg-booking px-4 text-body-bold font-bold text-on-brand hover:bg-booking-hover"
          >
            Quay lại trang chủ
          </Link>
        </div>
      </div>
    </main>
  )
}
