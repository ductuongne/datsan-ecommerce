'use client'

import { useState } from 'react'
import { Copy, FileDown } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import {
  getApiErrorMessage,
  triggerBlobDownload,
  type ApiBlobResponse,
} from '@/lib/api'
import { formatDateTimeVi } from '@/lib/format'
import { useCopyText } from '@/hooks/use-copy-text'
import { useToast } from '@/providers/toast-provider'
import type { SignedDocumentType } from '@/types/match'

interface SignedDocumentCardProps {
  docType: SignedDocumentType
  code: string
  amount: string
  paymentStatus: string
  accent?: 'booking' | 'shop'
  title: string
  description: string
  buttonLabel: string
  onDownload: () => Promise<ApiBlobResponse>
}

export function SignedDocumentCard({
  accent = 'booking',
  title,
  description,
  buttonLabel,
  onDownload,
}: SignedDocumentCardProps) {
  const { showToast } = useToast()
  const copyText = useCopyText()
  const [downloading, setDownloading] = useState(false)
  const [lastIssued, setLastIssued] = useState<{
    signature: string
    issuedAt: string
  } | null>(null)

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const res = await onDownload()
      triggerBlobDownload(res.blob, res.filename)
      if (res.signature && res.issuedAt) {
        setLastIssued({
          signature: res.signature,
          issuedAt: res.issuedAt,
        })
      }
      showToast(`Đã tải xuống ${res.filename}`, 'success')
    } catch (err) {
      showToast(
        getApiErrorMessage(err, 'Không thể tải tài liệu PDF lúc này'),
        'error',
      )
    } finally {
      setDownloading(false)
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-h2 font-bold text-primary">{title}</h2>
            <Badge variant={accent === 'shop' ? 'shop' : 'success'}>
              HMAC-SHA256
            </Badge>
          </div>
          <p className="mt-1 text-micro text-secondary">{description}</p>
        </div>

        <div className="flex flex-wrap gap-2 sm:shrink-0">
          <Button
            type="button"
            variant={accent}
            size="cta"
            isLoading={downloading}
            loadingText="Đang xuất PDF..."
            onClick={() => void handleDownload()}
            leftIcon={<FileDown className="h-4 w-4" strokeWidth={1.75} />}
          >
            {buttonLabel}
          </Button>
        </div>
      </div>

      {lastIssued ? (
        <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4 text-micro">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-primary">
              Chữ ký điện tử vừa phát hành
            </span>
            <span className="font-mono tabular-nums text-secondary">
              {formatDateTimeVi(lastIssued.issuedAt)}
            </span>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <code className="break-all rounded-md bg-surface px-3 py-2 font-mono text-micro text-primary">
              {lastIssued.signature}
            </code>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void copyText(lastIssued.signature, 'chữ ký HMAC')}
              leftIcon={<Copy className="h-4 w-4" strokeWidth={1.75} />}
              className="shrink-0"
            >
              Chép chữ ký
            </Button>
          </div>
          <p className="text-micro text-secondary">
            Lưu chữ ký này để đối soát tính toàn vẹn chứng từ PDF khi cần.
          </p>
        </div>
      ) : (
        <p className="text-micro text-secondary">
          Tài liệu PDF đính kèm mã QR và chữ ký số HMAC-SHA256 giúp chống chỉnh sửa nội dung.
        </p>
      )}
    </section>
  )
}
