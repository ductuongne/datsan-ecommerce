import { formatDateVi, formatVnd } from '@/lib/format'
import type {
  BookingHeatmapCell,
  DistrictDensityItem,
  FunnelStageItem,
  OperationalSafetyData,
  RevenueSeriesPoint,
} from '@/types/analytics'

export function RevenueBreakdownBars({ series }: { series: RevenueSeriesPoint[] }) {
  if (series.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg bg-surface-subtle p-4 text-micro text-secondary">
        Chưa có dữ liệu doanh thu trong kỳ đã chọn.
      </div>
    )
  }

  const recent = series.slice(-7)
  const maxVal = Math.max(
    1,
    ...recent.map((row) => Number(row.totalRevenue || 0)),
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4 text-micro">
        <span className="inline-flex items-center gap-2 text-primary">
          <span className="h-3 w-3 rounded-sm bg-booking" />
          Tiền sân (Booking)
        </span>
        <span className="inline-flex items-center gap-2 text-primary">
          <span className="h-3 w-3 rounded-sm bg-shop" />
          Phụ trợ tại sân
        </span>
        <span className="inline-flex items-center gap-2 text-primary">
          <span className="h-3 w-3 rounded-sm bg-secondary" />
          Sàn TMĐT
        </span>
      </div>

      <div className="overflow-x-auto rounded-lg bg-surface-subtle p-4">
        <div className="grid h-56 min-w-[340px] grid-cols-7 items-end gap-3">
          {recent.map((item) => {
            const bookingPct = Math.round((Number(item.courtRevenue || 0) / maxVal) * 100)
            const auxPct = Math.round((Number(item.auxRevenue || 0) / maxVal) * 100)
            const marketPct = Math.round((Number(item.marketplaceRevenue || 0) / maxVal) * 100)
            return (
              <div key={item.period} className="flex h-full flex-col items-center justify-end gap-2">
                <div className="flex h-full w-full max-w-10 flex-col justify-end overflow-hidden rounded-md bg-surface">
                  <div className="w-full bg-secondary" style={{ height: `${marketPct}%` }} />
                  <div className="w-full bg-shop" style={{ height: `${auxPct}%` }} />
                  <div className="w-full bg-booking" style={{ height: `${bookingPct}%` }} />
                </div>
                <span className="font-mono text-micro font-bold tabular-nums text-secondary">
                  {formatDateVi(item.period).slice(0, 5)}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function BookingHeatmapGrid({ cells }: { cells: BookingHeatmapCell[] }) {
  if (cells.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg bg-surface-subtle p-4 text-micro text-secondary">
        Chưa có dữ liệu mật độ khung giờ trong kỳ đã chọn.
      </div>
    )
  }

  const days = [
    { dow: 1, label: 'T2' },
    { dow: 2, label: 'T3' },
    { dow: 3, label: 'T4' },
    { dow: 4, label: 'T5' },
    { dow: 5, label: 'T6' },
    { dow: 6, label: 'T7' },
    { dow: 0, label: 'CN' },
  ]
  const slots = [
    { label: '05-08h', min: 5, max: 8 },
    { label: '08-11h', min: 8, max: 11 },
    { label: '11-14h', min: 11, max: 14 },
    { label: '14-17h', min: 14, max: 17 },
    { label: '17-20h', min: 17, max: 20 },
    { label: '20-23h', min: 20, max: 24 },
  ] as const
  const countMap = new Map<string, number>()
  let maxBookings = 1

  for (const c of cells) {
    const slot = slots.find((s) => c.hour >= s.min && c.hour < s.max)
    if (!slot) continue
    const key = `${c.dayOfWeek}:${slot.label}`
    const next = (countMap.get(key) ?? 0) + c.bookings
    countMap.set(key, next)
    if (next > maxBookings) maxBookings = next
  }

  return (
    <div className="overflow-x-auto rounded-lg bg-surface-subtle p-4">
      <div className="flex min-w-[420px] flex-col gap-3">
        <div className="grid grid-cols-[40px_repeat(6,1fr)] gap-2 text-center font-mono text-micro font-bold text-secondary">
          <span />
          {slots.map((slot) => (
            <span key={slot.label}>{slot.label}</span>
          ))}
        </div>
        {days.map((day) => (
          <div key={day.dow} className="grid grid-cols-[40px_repeat(6,1fr)] items-center gap-2">
            <span className="font-mono text-micro font-bold text-secondary">{day.label}</span>
            {slots.map((slot) => {
              const count = countMap.get(`${day.dow}:${slot.label}`) ?? 0
              const ratio = count / maxBookings
              return (
                <div
                  key={`${day.dow}-${slot.label}`}
                  title={`${day.label} ${slot.label} - ${count} lượt`}
                  className={
                    ratio >= 0.66
                      ? 'h-7 rounded-md bg-booking'
                      : ratio >= 0.25
                        ? 'h-7 rounded-md bg-booking-soft'
                        : 'h-7 rounded-md bg-surface-muted'
                  }
                />
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

export function DistrictRankingBars({ districts }: { districts: DistrictDensityItem[] }) {
  if (districts.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg bg-surface-subtle p-4 text-micro text-secondary">
        Chưa có dữ liệu phân bổ theo khu vực.
      </div>
    )
  }

  const top = districts.slice(0, 5)
  const maxRevenue = Math.max(1, ...top.map((d) => Number(d.totalRevenue || 0)))

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4">
      {top.map((row) => {
        const pct = Math.round((Number(row.totalRevenue || 0) / maxRevenue) * 100)
        return (
          <div key={row.district} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-micro">
              <span className="font-bold text-primary">{row.district}</span>
              <span className="font-mono font-bold tabular-nums text-primary">
                {formatVnd(row.totalRevenue)}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-md bg-surface-muted">
              <div className="h-full bg-secondary" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function ConversionFunnelBars({ stages }: { stages: FunnelStageItem[] }) {
  if (stages.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg bg-surface-subtle p-4 text-micro text-secondary">
        Chưa có dữ liệu phễu chuyển đổi.
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4">
      {stages.map((step) => (
        <div key={step.stage} className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-micro">
            <span className="font-bold text-primary">{step.label}</span>
            <span className="font-mono font-bold tabular-nums text-booking">
              {step.sessions} ({step.overallConversionPercent}%)
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-md bg-surface-muted">
            <div
              className="h-full bg-booking"
              style={{ width: `${Math.min(100, step.overallConversionPercent)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

export function OperationalSafetySummary({ safety }: { safety?: OperationalSafetyData }) {
  if (!safety) {
    return (
      <div className="rounded-lg bg-surface-subtle p-4 text-micro text-secondary">
        Chưa có dữ liệu an toàn vận hành.
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-4 rounded-lg bg-surface-subtle p-5 md:grid-cols-3">
      <div className="rounded-md bg-surface p-4">
        <p className="text-micro text-secondary">Giao dịch thanh toán</p>
        <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-booking">
          {safety.paymentHealth.paidCount}/{safety.paymentHealth.totalTransactions}
        </p>
        <p className="text-micro text-secondary">
          Tỷ lệ lỗi: {safety.paymentHealth.failureRatePercent}%
        </p>
      </div>
      <div className="rounded-md bg-surface p-4">
        <p className="text-micro text-secondary">Tỷ lệ hủy sân / hủy đơn</p>
        <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
          {safety.cancellationMonitoring.bookingCancelRatePercent}% /{' '}
          {safety.cancellationMonitoring.orderCancelRatePercent}%
        </p>
        <p className="text-micro text-secondary">
          Hủy sân: {safety.cancellationMonitoring.cancelledBookings} - Hủy đơn:{' '}
          {safety.cancellationMonitoring.cancelledOrders}
        </p>
      </div>
      <div className="rounded-md bg-surface p-4">
        <p className="text-micro text-secondary">Click nghi ngờ gắn cờ</p>
        <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-shop">
          {safety.clickFraudMonitoring.suspiciousClicks}
        </p>
        <p className="text-micro text-secondary">
          Tỷ lệ: {safety.clickFraudMonitoring.fraudRatePercent}% trên{' '}
          {safety.clickFraudMonitoring.totalEvents} sự kiện
        </p>
      </div>
    </div>
  )
}
