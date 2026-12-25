'use client'

import Image from 'next/image'
import { CheckCircle2, Copy, QrCode } from 'lucide-react'
import { Button } from '@/components/ui'
import { formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'

interface VietQrBoxProps {
  amount: string
  transferContent: string
  qrCodeUrl: string | null
  helperText?: string
}

export function VietQrBox({
  amount,
  transferContent,
  qrCodeUrl,
  helperText = 'Hệ thống tự động xác nhận ngay khi nhận được chuyển khoản.',
}: VietQrBoxProps) {
  const { showToast } = useToast()

  const handleCopyContent = async () => {
    try {
      await navigator.clipboard.writeText(transferContent)
      showToast('Đã sao chép nội dung chuyển khoản', 'success')
    } catch {
      showToast('Không thể sao chép tự động, vui lòng bôi đen để chép', 'neutral')
    }
  }

  return (
    <div className="flex flex-col items-center gap-4 rounded-lg bg-surface-subtle p-5 text-center">
      <div className="flex h-52 w-52 items-center justify-center overflow-hidden rounded-lg bg-surface p-2">
        {qrCodeUrl ? (
          <Image
            src={qrCodeUrl}
            alt={`Mã VietQR ${transferContent}`}
            width={196}
            height={196}
            unoptimized
            className="h-full w-full object-contain"
          />
        ) : (
          <QrCode className="h-24 w-24 text-primary" strokeWidth={1.5} />
        )}
      </div>

      <div className="flex flex-col gap-1">
        <p className="text-micro text-secondary">Số tiền cần chuyển</p>
        <p className="font-mono text-h2 font-bold tabular-nums text-booking sm:text-h1">
          {formatVnd(amount)}
        </p>
      </div>

      <div className="flex w-full flex-col gap-2 rounded-md bg-surface p-3">
        <p className="text-micro text-secondary">Nội dung chuyển khoản bắt buộc</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 break-all text-left font-mono text-body-bold font-bold tabular-nums text-primary">
            {transferContent}
          </span>
          <Button
            variant="secondary"
            onClick={handleCopyContent}
            leftIcon={<Copy className="h-4 w-4" strokeWidth={1.75} />}
          >
            Sao chép
          </Button>
        </div>
      </div>

      <p className="flex items-center gap-1.5 text-micro text-booking">
        <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        <span>{helperText}</span>
      </p>
    </div>
  )
}
