'use client'

import { QRCodeSVG } from 'qrcode.react'
import { CheckCircle2 } from 'lucide-react'
import { formatDateVi, formatTimeRange } from '@/lib/format'

interface QrTicketProps {
  bookingCode: string
  qrToken: string
  venueName?: string
  courtName?: string
  bookingDate: string
  startTime: string
  endTime: string
}

export function QrTicket({
  bookingCode,
  qrToken,
  venueName,
  courtName,
  bookingDate,
  startTime,
  endTime,
}: QrTicketProps) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-lg bg-booking-soft p-6 text-center">
      <div className="inline-flex items-center gap-2 text-label font-bold text-booking">
        <CheckCircle2 className="h-5 w-5" strokeWidth={1.75} />
        <span>Vé QR Check-in sân</span>
      </div>

      <div className="rounded-lg bg-surface p-4">
        <QRCodeSVG value={qrToken} size={192} level="M" />
      </div>

      <div className="flex flex-col gap-1">
        <p className="font-mono text-h2 font-bold tabular-nums text-primary">{bookingCode}</p>
        {venueName ? <p className="text-body-bold font-bold text-primary">{venueName}</p> : null}
        {courtName ? <p className="text-micro text-secondary">{courtName}</p> : null}
        <p className="font-mono text-micro font-bold tabular-nums text-booking">
          {formatDateVi(bookingDate)} | {formatTimeRange(startTime, endTime)}
        </p>
      </div>

      <p className="text-micro text-secondary">
        Xuất trình mã QR này cho nhân viên lễ tân tại sân để xác thực check-in.
      </p>
    </div>
  )
}
