'use client'

import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Modal, Textarea } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import { forceCancelBooking } from '../services/booking.service'
import type { BookingItem } from '@/types/booking'

interface ForceCancelBookingModalProps {
  booking: BookingItem | null
  onClose: () => void
  onSuccess?: () => void
}

export function ForceCancelBookingModal({
  booking,
  onClose,
  onSuccess,
}: ForceCancelBookingModalProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleClose = () => {
    setReason('')
    setError(null)
    onClose()
  }

  const cancelMutation = useMutation({
    mutationFn: () =>
      forceCancelBooking(booking!.id, { reason: reason.trim() }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'bookings'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'bookings'] })
      showToast(
        booking?.paymentStatus === 'PAID' || booking?.paymentMode === 'SPLIT_MATCH'
          ? `Đã hủy lịch ${booking?.bookingCode} và hoàn tiền về ví khách hàng`
          : `Đã hủy lịch giữ chỗ ${booking?.bookingCode}`,
        'success',
      )
      onSuccess?.()
      handleClose()
    },
    onError: (err) => {
      setError(getApiErrorMessage(err, 'Không thể hủy lịch đặt sân này'))
    },
  })

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (reason.trim().length < 3) {
      setError('Vui lòng nhập lý do hủy lịch tối thiểu 3 ký tự.')
      return
    }
    setError(null)
    cancelMutation.mutate()
  }

  return (
    <Modal
      open={Boolean(booking)}
      onClose={handleClose}
      title={`Hủy lịch & Hoàn ví (${booking?.bookingCode ?? ''})`}
      description="Áp dụng cho trường hợp sự cố sân, thời tiết xấu hoặc yêu cầu vận hành."
    >
      {booking ? (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="rounded-lg bg-surface-subtle p-4 text-micro">
            <p className="font-bold text-primary">
              {booking.court?.venue.name ?? 'Cụm sân'} |{' '}
              {booking.court?.name ?? `Sân #${booking.courtId}`}
            </p>
            <p className="mt-1 text-secondary">
              {booking.paymentMode === 'SPLIT_MATCH'
                ? 'Lịch ghép đội chia tiền: mọi suất đã thanh toán sẽ tự động hoàn về ví từng thành viên và nhả voucher.'
                : booking.paymentStatus === 'PAID'
                  ? `Số tiền ${formatVnd(booking.finalAmount)} sẽ tự động hoàn vào ví khách hàng và nhả voucher.`
                  : 'Lịch đang giữ chỗ chưa thanh toán sẽ được hủy và mở lại khung giờ ngay.'}
            </p>
          </div>

          <Textarea
            label="Lý do hủy lịch (bắt buộc)"
            rows={3}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value)
              if (error) setError(null)
            }}
            placeholder="Ví dụ: Mưa lớn ngập sân, sự cố mất điện hệ thống đèn..."
            error={error ?? undefined}
            microText="Lý do này sẽ gửi trực tiếp trong thông báo tới khách hàng."
            required
          />

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={cancelMutation.isPending}
              onClick={handleClose}
            >
              Đóng
            </Button>
            <Button
              type="submit"
              variant="danger"
              isLoading={cancelMutation.isPending}
              loadingText="Đang hủy & hoàn ví..."
            >
              Xác nhận hủy lịch
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  )
}
