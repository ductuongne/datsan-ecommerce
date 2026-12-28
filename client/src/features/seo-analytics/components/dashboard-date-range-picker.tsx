'use client'

import { useEffect, useRef, useState } from 'react'
import { CalendarRange, X } from 'lucide-react'
import { Button } from '@/components/ui'
import { cn } from '@/lib/cn'
import { getVietnamTodayIso } from '@/lib/format'

export type DateRangePreset = 7 | 30 | 90 | 180 | 'custom'

export interface DashboardDateRangeValue {
  preset: DateRangePreset
  fromDate: string
  toDate: string
}

function formatYmdToVi(ymd: string): string {
  const [year, month, day] = ymd.split('-')
  if (!year || !month || !day) return ymd
  return `${day}/${month}/${year}`
}

export function createPresetDateRange(days: 7 | 30 | 90 | 180): DashboardDateRangeValue {
  const todayIso = getVietnamTodayIso()
  const fromIso = getVietnamTodayIso(new Date(Date.now() - days * 24 * 60 * 60 * 1000))
  return {
    preset: days,
    fromDate: fromIso,
    toDate: todayIso,
  }
}

export function resolveApiDateRange(value: DashboardDateRangeValue): {
  from: string
  to: string
  cacheKey: string
  label: string
} {
  const from = new Date(`${value.fromDate}T00:00:00.000+07:00`).toISOString()
  const to = new Date(`${value.toDate}T23:59:59.999+07:00`).toISOString()
  const cacheKey = `${value.preset}:${value.fromDate}:${value.toDate}`
  const label =
    value.preset === 'custom'
      ? `Từ ${formatYmdToVi(value.fromDate)} đến ${formatYmdToVi(value.toDate)}`
      : value.preset === 180
        ? '6 tháng gần nhất'
        : `${value.preset} ngày gần nhất`

  return { from, to, cacheKey, label }
}

function formatYmdToShortVi(ymd: string): string {
  const [, month, day] = ymd.split('-')
  if (!month || !day) return ymd
  return `${day}/${month}`
}

export function DashboardDateRangePicker({
  value,
  onChange,
}: {
  value: DashboardDateRangeValue
  onChange: (next: DashboardDateRangeValue) => void
}) {
  const [open, setOpen] = useState(false)
  const [draftFrom, setDraftFrom] = useState(value.fromDate)
  const [draftTo, setDraftTo] = useState(value.toDate)
  const [error, setError] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const today = getVietnamTodayIso()

  useEffect(() => {
    if (!open) return

    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleSelectPreset = (days: 7 | 30 | 90 | 180) => {
    const next = createPresetDateRange(days)
    setOpen(false)
    setDraftFrom(next.fromDate)
    setDraftTo(next.toDate)
    setError(null)
    onChange(next)
  }

  const handleToggleCustom = () => {
    if (open) {
      setOpen(false)
      return
    }
    setDraftFrom(value.fromDate)
    setDraftTo(value.toDate)
    setError(null)
    setOpen(true)
  }

  const handleApplyCustom = () => {
    if (!draftFrom || !draftTo) {
      setError('Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.')
      return
    }
    if (draftFrom > draftTo) {
      setError('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.')
      return
    }
    const diffDays =
      (new Date(draftTo).getTime() - new Date(draftFrom).getTime()) /
      (24 * 60 * 60 * 1000)
    if (diffDays > 366) {
      setError('Khoảng thời gian thống kê tối đa là 366 ngày.')
      return
    }
    setError(null)
    setOpen(false)
    onChange({
      preset: 'custom',
      fromDate: draftFrom,
      toDate: draftTo,
    })
  }

  const customButtonLabel =
    value.preset === 'custom'
      ? `${formatYmdToShortVi(value.fromDate)} - ${formatYmdToShortVi(value.toDate)}`
      : 'Tùy chỉnh'

  return (
    <div ref={containerRef} className="relative flex flex-wrap gap-2">
      {([7, 30, 90, 180] as const).map((d) => (
        <button
          key={d}
          type="button"
          onClick={() => handleSelectPreset(d)}
          className={cn(
            'h-11 cursor-pointer rounded-md px-3.5 text-label font-bold',
            value.preset === d
              ? 'bg-booking text-on-brand'
              : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
          )}
        >
          {d === 180 ? '6 tháng' : `${d} ngày`}
        </button>
      ))}

      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={handleToggleCustom}
        className={cn(
          'inline-flex h-11 cursor-pointer items-center gap-2 rounded-md px-3.5 text-label font-bold',
          value.preset === 'custom' || open
            ? 'bg-booking text-on-brand'
            : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
        )}
      >
        <CalendarRange className="h-4 w-4" strokeWidth={1.75} />
        <span className={value.preset === 'custom' ? 'font-mono tabular-nums' : undefined}>
          {customButtonLabel}
        </span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Chọn khoảng ngày tùy chỉnh"
          className="absolute left-0 top-full z-30 mt-2 w-[21rem] max-w-[calc(100vw-2rem)] rounded-lg bg-surface p-4 shadow-xl sm:left-auto sm:right-0"
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-body-bold font-bold text-primary">Chọn khoảng ngày</span>
            <button
              type="button"
              aria-label="Đóng chọn ngày"
              onClick={() => setOpen(false)}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md text-secondary hover:bg-surface-subtle hover:text-primary"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>

          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-micro font-bold text-secondary">Từ ngày</span>
              <input
                type="date"
                value={draftFrom}
                max={draftTo || today}
                onChange={(event) => {
                  setDraftFrom(event.target.value)
                  if (error) setError(null)
                }}
                className="h-11 w-full rounded-md border border-outline bg-surface px-3 font-mono text-body tabular-nums text-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-micro font-bold text-secondary">Đến ngày</span>
              <input
                type="date"
                value={draftTo}
                min={draftFrom}
                max={today}
                onChange={(event) => {
                  setDraftTo(event.target.value)
                  if (error) setError(null)
                }}
                className="h-11 w-full rounded-md border border-outline bg-surface px-3 font-mono text-body tabular-nums text-primary"
              />
            </label>

            {error ? <p className="text-micro font-bold text-error">{error}</p> : null}

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Hủy
              </Button>
              <Button type="button" variant="booking" onClick={handleApplyCustom}>
                Áp dụng
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
