'use client'

import { Badge } from '@/components/ui'
import { cn } from '@/lib/cn'
import { formatSlotCategory, formatVnd } from '@/lib/format'
import { SPORT_LABELS } from '../schemas/booking.schema'
import type { AvailabilitySlot, CourtAvailabilityItem } from '@/types/booking'

export function filterValidContiguousSlots(
  selectedSlots: AvailabilitySlot[],
  latestCourt?: CourtAvailabilityItem,
): AvailabilitySlot[] {
  if (!latestCourt || selectedSlots.length === 0) return []
  const valid = selectedSlots.filter((sel) => {
    const latest = latestCourt.slots.find(
      (s) => s.startTime === sel.startTime && s.endTime === sel.endTime,
    )
    return Boolean(latest && !latest.isBooked && !latest.isPast)
  })
  if (valid.length <= 1) return valid
  const contiguous: AvailabilitySlot[] = [valid[0]]
  for (let i = 1; i < valid.length; i += 1) {
    if (valid[i].startTime === contiguous[contiguous.length - 1].endTime) {
      contiguous.push(valid[i])
    } else {
      break
    }
  }
  return contiguous
}

interface SlotPickerProps {
  courts: CourtAvailabilityItem[]
  selectedCourtId: number | null
  selectedSlots: AvailabilitySlot[]
  onSelectRange: (court: CourtAvailabilityItem, slots: AvailabilitySlot[]) => void
  compact?: boolean
}

export function SlotPicker({
  courts,
  selectedCourtId,
  selectedSlots,
  onSelectRange,
  compact = false,
}: SlotPickerProps) {
  if (courts.length === 0) {
    return (
      <div className="rounded-lg bg-surface-subtle p-6 text-center text-micro text-secondary">
        Không có sân con nào khả dụng cho bộ lọc hiện tại.
      </div>
    )
  }

  const handleSlotClick = (court: CourtAvailabilityItem, slot: AvailabilitySlot) => {
    if (slot.isBooked || slot.isPast) return

    if (selectedCourtId !== court.courtId || selectedSlots.length === 0) {
      onSelectRange(court, [slot])
      return
    }

    const alreadySelected = selectedSlots.some(
      (s) => s.startTime === slot.startTime && s.endTime === slot.endTime,
    )
    if (alreadySelected) {
      if (selectedSlots.length === 1) {
        onSelectRange(court, [])
      } else if (
        selectedSlots[0].startTime === slot.startTime &&
        selectedSlots[0].endTime === slot.endTime
      ) {
        onSelectRange(court, selectedSlots.slice(1))
      } else if (
        selectedSlots[selectedSlots.length - 1].startTime === slot.startTime &&
        selectedSlots[selectedSlots.length - 1].endTime === slot.endTime
      ) {
        onSelectRange(court, selectedSlots.slice(0, -1))
      } else {
        onSelectRange(court, [slot])
      }
      return
    }

    const first = selectedSlots[0]
    const last = selectedSlots[selectedSlots.length - 1]
    if (slot.startTime === last.endTime) {
      onSelectRange(court, [...selectedSlots, slot])
      return
    }
    if (slot.endTime === first.startTime) {
      onSelectRange(court, [slot, ...selectedSlots])
      return
    }

    onSelectRange(court, [slot])
  }

  return (
    <div className="flex flex-col gap-5">
      {courts.map((court) => (
        <div key={court.courtId} className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-body-bold font-bold text-primary">{court.name}</h3>
              <p className="text-micro text-secondary">
                {SPORT_LABELS[court.sportType]} | {court.surfaceType} |{' '}
                {court.isIndoor ? 'Trong nhà' : 'Ngoài trời'}
              </p>
            </div>
            <Badge variant="neutral">
              Giá gốc {formatVnd(court.basePricePerHour)}/giờ
            </Badge>
          </div>

          <div
            className={cn(
              'grid gap-2',
              compact
                ? 'grid-cols-2 sm:grid-cols-3'
                : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4',
            )}
          >
            {court.slots.map((slot) => {
              const isUnavailable = slot.isBooked || Boolean(slot.isPast)
              const isSelected =
                selectedCourtId === court.courtId &&
                selectedSlots.some(
                  (s) => s.startTime === slot.startTime && s.endTime === slot.endTime,
                )

              return (
                <button
                  key={`${court.courtId}-${slot.startTime}`}
                  type="button"
                  disabled={isUnavailable}
                  onClick={() => handleSlotClick(court, slot)}
                  className={cn(
                    'flex min-h-16 flex-col items-start justify-between gap-1 rounded-md p-2.5 text-left',
                    isUnavailable
                      ? 'cursor-not-allowed bg-surface-muted text-secondary line-through'
                      : isSelected
                        ? 'cursor-pointer bg-booking text-on-brand'
                        : 'cursor-pointer border border-outline bg-surface text-primary hover:bg-booking-soft',
                  )}
                >
                  <span className="font-mono text-label font-bold tabular-nums">
                    {slot.startTime} - {slot.endTime}
                  </span>
                  <div className="flex w-full flex-col items-start gap-0.5">
                    <span className="font-mono text-micro font-bold tabular-nums">
                      {formatVnd(slot.price)}
                    </span>
                    <span
                      className={cn(
                        'text-micro',
                        isSelected ? 'text-on-brand/90' : 'text-secondary',
                      )}
                    >
                      {slot.isBooked
                        ? 'Đã đặt'
                        : slot.isPast
                          ? 'Đã qua giờ'
                          : isSelected
                            ? 'Đã chọn'
                            : formatSlotCategory(slot.slotCategory)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
