'use client'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-[28rem] rounded-lg bg-surface p-6 text-center">
        <h1 className="text-h2 font-bold text-primary">Đã xảy ra sự cố</h1>
        <p className="mt-2 text-body text-secondary">
          {error.message || 'Không thể tải nội dung lúc này. Vui lòng thử lại.'}
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-11 items-center justify-center rounded-md bg-booking px-4 text-body-bold font-bold text-on-brand hover:bg-booking-hover"
          >
            Thử lại
          </button>
        </div>
      </div>
    </main>
  )
}
