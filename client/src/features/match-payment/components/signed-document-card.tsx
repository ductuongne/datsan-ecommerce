'use client'

import { useState } from 'react'
import { FileDown } from 'lucide-react'
import { Button } from '@/components/ui'
import {
  getApiErrorMessage,
  triggerBlobDownload,
  type ApiBlobResponse,
} from '@/lib/api'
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
  const [downloading, setDownloading] = useState(false)

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const res = await onDownload()
      triggerBlobDownload(res.blob, res.filename)
      showToast(`Đã tải xuống ${res.filename}`, 'success')
    } catch (err) {
      showToast(
        getApiErrorMessage(err, 'Không thể tải hóa đơn PDF lúc này'),
        'error',
      )
    } finally {
      setDownloading(false)
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg bg-surface p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div className="min-w-0">
        <h2 className="text-h2 font-bold text-primary">{title}</h2>
        <p className="mt-1 text-micro text-secondary">{description}</p>
      </div>

      <Button
        type="button"
        variant={accent}
        size="cta"
        isLoading={downloading}
        loadingText="Đang xuất PDF..."
        onClick={() => void handleDownload()}
        leftIcon={<FileDown className="h-4 w-4" strokeWidth={1.75} />}
        className="w-full shrink-0 sm:w-auto"
      >
        {buttonLabel}
      </Button>
    </section>
  )
}
