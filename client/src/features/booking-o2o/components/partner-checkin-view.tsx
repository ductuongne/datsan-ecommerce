'use client'

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Camera, CheckCircle2, QrCode, XCircle } from 'lucide-react'
import { Button, Input } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatDateVi, formatTimeRange } from '@/lib/format'
import { checkInBooking } from '../services/booking.service'
import { QrCameraScanner } from './qr-camera-scanner'
import type { BookingItem } from '@/types/booking'

export function PartnerCheckinView() {
  const queryClient = useQueryClient()
  const [qrToken, setQrToken] = useState('')
  const [scannerOpen, setScannerOpen] = useState(false)
  const [result, setResult] = useState<{
    ok: boolean
    message: string
    booking?: BookingItem
  } | null>(null)

  const checkInMutation = useMutation({
    mutationFn: (token: string) => checkInBooking(token),
    onSuccess: (booking) => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'bookings'] })
      setResult({
        ok: true,
        message: `Hợp lệ: ${booking.bookingCode} - ${booking.court?.name ?? `Sân #${booking.courtId}`}`,
        booking,
      })
      setQrToken('')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Mã QR không hợp lệ hoặc đã dùng')
      setResult({ ok: false, message: msg })
    },
  })

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = qrToken.trim()
    if (!trimmed) return
    checkInMutation.mutate(trimmed)
  }

  const handleScanned = (token: string) => {
    setQrToken(token)
    setScannerOpen(false)
    checkInMutation.mutate(token)
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-lg bg-surface p-6">
        <h1 className="text-h2 font-bold text-primary">Check-in vé QR khách đến sân</h1>
        <p className="mt-1 text-micro text-secondary">
          Quét bằng camera hoặc dán chuỗi mã QR từ vé của khách để xác thực HMAC và mở ca sân.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              label="Mã QR Check-in (qrToken)"
              value={qrToken}
              onChange={(e) => setQrToken(e.target.value)}
              placeholder="Dán chuỗi mã QR tại đây..."
              required
            />
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              type="button"
              variant="secondary"
              size="cta"
              onClick={() => setScannerOpen(true)}
              disabled={checkInMutation.isPending}
              leftIcon={<Camera className="h-4 w-4" strokeWidth={1.75} />}
            >
              Quét bằng camera
            </Button>
            <Button
              type="submit"
              variant="booking"
              size="cta"
              disabled={!qrToken.trim() || checkInMutation.isPending}
              leftIcon={<QrCode className="h-4 w-4" strokeWidth={1.75} />}
            >
              {checkInMutation.isPending ? 'Đang xác thực...' : 'Xác thực Check-in'}
            </Button>
          </div>
        </form>
      </section>

      {scannerOpen ? (
        <QrCameraScanner
          onClose={() => setScannerOpen(false)}
          onDetected={handleScanned}
        />
      ) : null}

      {result ? (
        <section
          className={
            result.ok
              ? 'flex min-h-16 flex-wrap items-center justify-between gap-4 rounded-lg bg-booking px-6 py-4 text-on-brand'
              : 'flex min-h-16 flex-wrap items-center justify-between gap-4 rounded-lg bg-error px-6 py-4 text-on-brand'
          }
        >
          <div className="flex items-center gap-3">
            {result.ok ? (
              <CheckCircle2 className="h-6 w-6 shrink-0" strokeWidth={2} />
            ) : (
              <XCircle className="h-6 w-6 shrink-0" strokeWidth={2} />
            )}
            <div>
              <p className="text-body-bold font-bold">{result.message}</p>
              {result.booking ? (
                <p className="font-mono text-micro tabular-nums">
                  Khách: {result.booking.user?.fullName ?? `#${result.booking.userId}`} |{' '}
                  {formatDateVi(result.booking.bookingDate)} |{' '}
                  {formatTimeRange(result.booking.startTime, result.booking.endTime)}
                </p>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  )
}
