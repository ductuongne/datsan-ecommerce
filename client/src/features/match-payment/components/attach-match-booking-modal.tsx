'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Input, Modal, Skeleton } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatVnd, getVietnamTodayIso } from '@/lib/format'
import { getAnalyticsSessionId, getUtmAttribution, trackEvent } from '@/lib/tracking'
import { useDebounce } from '@/hooks/use-debounce'
import {
  filterValidContiguousSlots,
  SlotPicker,
} from '@/features/booking-o2o/components/slot-picker'
import { useVenueAvailability } from '@/features/booking-o2o/hooks/use-venue-availability'
import { listVenues } from '@/features/booking-o2o/services/venue.service'
import { VoucherPickerInput } from '@/features/engage-promo/components/voucher-picker-input'
import { useToast } from '@/providers/toast-provider'
import { attachMatchBooking } from '../services/match.service'
import type { AvailabilitySlot, CourtAvailabilityItem, VenueSummaryItem } from '@/types/booking'
import type { TeamMatchItem } from '@/types/match'

export function AttachMatchBookingModal({
  open,
  onClose,
  match,
}: {
  open: boolean
  onClose: () => void
  match: TeamMatchItem
}) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const defaultDate = match.matchDate.slice(0, 10)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 300)
  const [selectedVenue, setSelectedVenue] = useState<VenueSummaryItem | null>(null)
  const [bookingDate, setBookingDate] = useState(defaultDate)
  const [selectedCourt, setSelectedCourt] = useState<CourtAvailabilityItem | null>(null)
  const [selectedSlots, setSelectedSlots] = useState<AvailabilitySlot[]>([])
  const [hostVoucherCode, setHostVoucherCode] = useState('')

  const handleClose = () => {
    setSearch('')
    setSelectedVenue(null)
    setBookingDate(defaultDate)
    setSelectedCourt(null)
    setSelectedSlots([])
    setHostVoucherCode('')
    onClose()
  }

  const venuesQuery = useQuery({
    queryKey: ['match', 'attach-venues', match.sportType, match.province, debouncedSearch],
    queryFn: () =>
      listVenues({
        page: 1,
        limit: 8,
        sportType: match.sportType,
        province: match.province,
        search: debouncedSearch.trim() || undefined,
      }),
    enabled: open,
  })

  const availabilityQuery = useVenueAvailability(open ? selectedVenue?.id : undefined, {
    date: bookingDate,
    sportType: match.sportType,
    slotDurationMinutes: 60,
  })

  const activeCourtFromQuery = availabilityQuery.data?.courts.find(
    (c) => c.courtId === selectedCourt?.courtId,
  )
  const validSelectedSlots = filterValidContiguousSlots(selectedSlots, activeCourtFromQuery)

  const attachMutation = useMutation({
    mutationFn: () => {
      const utm = getUtmAttribution()
      return attachMatchBooking(match.id, {
        courtId: selectedCourt!.courtId,
        bookingDate,
        startTime: validSelectedSlots[0].startTime,
        endTime: validSelectedSlots[validSelectedSlots.length - 1].endTime,
        hostVoucherCode: hostVoucherCode.trim()
          ? hostVoucherCode.trim().toUpperCase()
          : undefined,
        sessionId: getAnalyticsSessionId(),
        ...utm,
      })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['team-match', match.inviteCode] })
      showToast('Đã giữ chỗ sân cho phòng ghép kèo (10 phút đầu cho chủ phòng)', 'success')
      handleClose()
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể gắn sân cho kèo')
      showToast(msg, 'error')
    },
  })

  const subtotal = validSelectedSlots.reduce(
    (sum, s) => sum + BigInt(Math.round(Number(s.price || 0))),
    BigInt(0),
  )

  const estimatedHostShare = (() => {
    const target = BigInt(Math.max(1, match.targetSlots))
    const guestMembers = (match.members ?? []).filter(
      (m) => m.userId !== match.hostUserId,
    )
    const guestSum = guestMembers.reduce(
      (sum, m) => sum + (subtotal * BigInt(m.slots)) / target,
      BigInt(0),
    )
    return subtotal > guestSum ? subtotal - guestSum : BigInt(0)
  })()

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Chọn sân & Giữ chỗ cho kèo"
      maxWidthClassName="max-w-3xl"
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Tìm cụm sân"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nhập tên sân hoặc quận..."
          />
          <Input
            label="Ngày đặt sân"
            type="date"
            min={getVietnamTodayIso()}
            value={bookingDate}
            onChange={(e) => {
              setBookingDate(e.target.value)
              setSelectedCourt(null)
              setSelectedSlots([])
            }}
          />
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-label font-bold text-primary">1. Chọn cụm sân</p>
          {venuesQuery.isLoading ? (
            <Skeleton className="h-20 w-full" rounded="md" />
          ) : (venuesQuery.data?.data ?? []).length === 0 ? (
            <p className="text-micro text-secondary">Không tìm thấy cụm sân phù hợp.</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(venuesQuery.data?.data ?? []).map((v) => {
                const active = selectedVenue?.id === v.id
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setSelectedVenue(v)
                      setSelectedCourt(null)
                      setSelectedSlots([])
                    }}
                    className={`cursor-pointer rounded-md p-3 text-left ${
                      active
                        ? 'bg-booking text-on-brand'
                        : 'bg-surface-subtle text-primary hover:bg-surface-muted'
                    }`}
                  >
                    <p className="truncate text-label font-bold">{v.name}</p>
                    <p className="truncate text-micro opacity-85">
                      {v.district}, {v.province}
                    </p>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {selectedVenue ? (
          <div className="flex flex-col gap-2">
            <p className="text-label font-bold text-primary">2. Chọn sân con & Khung giờ</p>
            {availabilityQuery.isLoading ? (
              <Skeleton className="h-40 w-full" rounded="md" />
            ) : (
              <SlotPicker
                courts={availabilityQuery.data?.courts ?? []}
                selectedCourtId={selectedCourt?.courtId ?? null}
                selectedSlots={validSelectedSlots}
                onSelectRange={(court, slots) => {
                  const hadNoSelection = selectedSlots.length === 0
                  setSelectedCourt(slots.length > 0 ? court : null)
                  setSelectedSlots(slots)
                  if (hadNoSelection && slots.length >= 1) {
                    void trackEvent({
                      eventType: 'ADD_TO_CART',
                      pageUrl: `/keo/${match.inviteCode}`,
                      targetEntityType: 'Court',
                      targetEntityId: court.courtId,
                      searchDistrict: selectedVenue?.district || match.district,
                    })
                  }
                }}
              />
            )}
          </div>
        ) : null}

        {selectedCourt && validSelectedSlots.length > 0 ? (
          <div className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-micro">
              <span className="font-bold text-primary">
                {selectedCourt.name} | {validSelectedSlots[0].startTime} -{' '}
                {validSelectedSlots[validSelectedSlots.length - 1].endTime}
              </span>
              <span className="font-mono text-body-bold font-bold tabular-nums text-booking">
                Tổng dự kiến: {formatVnd(subtotal)}
              </span>
            </div>

            <VoucherPickerInput
              label="Mã voucher của chủ phòng (tùy chọn)"
              placeholder="Chọn hoặc nhập mã voucher chia kèo"
              value={hostVoucherCode}
              onChange={setHostVoucherCode}
              accent="booking"
              targetType="SPLIT_SHARE"
              orderAmount={estimatedHostShare.toString()}
              slotStartTime={validSelectedSlots[0]?.startTime}
              slotEndTime={validSelectedSlots[validSelectedSlots.length - 1]?.endTime}
              dropdownPlacement="top"
            />
          </div>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={handleClose}>
            Đóng
          </Button>
          <Button
            type="button"
            variant="booking"
            disabled={!selectedCourt || validSelectedSlots.length === 0 || attachMutation.isPending}
            onClick={() => {
              if (selectedCourt) {
                void trackEvent({
                  eventType: 'BEGIN_CHECKOUT',
                  pageUrl: `/keo/${match.inviteCode}`,
                  targetEntityType: 'Court',
                  targetEntityId: selectedCourt.courtId,
                  searchDistrict: selectedVenue?.district || match.district,
                })
              }
              attachMutation.mutate()
            }}
          >
            {attachMutation.isPending ? 'Đang giữ sân...' : 'Xác nhận giữ sân ghép kèo'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
