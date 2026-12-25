import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Skeleton } from '@/components/ui'
import { VerifyDocumentView } from '@/features/match-payment/components/verify-document-view'

export const metadata: Metadata = {
  title: 'Xác thực chứng từ điện tử HMAC-SHA256',
  description:
    'Kiểm tra tính toàn vẹn chữ ký số HMAC-SHA256 trên vé đặt sân và hóa đơn điện tử PDF do DatSanVN phát hành.',
}

export default function VerifyDocumentPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
          <Skeleton className="h-96 w-full" rounded="lg" />
        </main>
      }
    >
      <VerifyDocumentView />
    </Suspense>
  )
}
