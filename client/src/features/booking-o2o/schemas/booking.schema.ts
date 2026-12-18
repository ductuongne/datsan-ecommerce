import { z } from 'zod'
import type { BookingStatus, PaymentStatus, SportType } from '@/types/booking'

export const SPORT_LABELS: Record<SportType, string> = {
  FOOTBALL: 'Bóng đá',
  BADMINTON: 'Cầu lông',
  PICKLEBALL: 'Pickleball',
  TENNIS: 'Tennis',
  BASKETBALL: 'Bóng rổ',
  VOLLEYBALL: 'Bóng chuyền',
}

export const SPORT_OPTIONS: ReadonlyArray<{ value: SportType; label: string }> = [
  { value: 'FOOTBALL', label: 'Bóng đá' },
  { value: 'BADMINTON', label: 'Cầu lông' },
  { value: 'PICKLEBALL', label: 'Pickleball' },
  { value: 'TENNIS', label: 'Tennis' },
  { value: 'BASKETBALL', label: 'Bóng rổ' },
  { value: 'VOLLEYBALL', label: 'Bóng chuyền' },
]

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  PENDING_HOLD: 'Đang giữ chỗ',
  CONFIRMED: 'Đã xác nhận',
  CHECKED_IN: 'Đã check-in',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: 'Chờ thanh toán',
  PAID: 'Đã thanh toán',
  FAILED: 'Thất bại',
  REFUNDED: 'Đã hoàn tiền',
}

const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/

export const createBookingFormSchema = z.object({
  courtId: z.number().int().positive('Vui lòng chọn sân con'),
  bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày đặt không hợp lệ'),
  startTime: z.string().regex(HH_MM_REGEX, 'Giờ bắt đầu không hợp lệ'),
  endTime: z.string().regex(HH_MM_REGEX, 'Giờ kết thúc không hợp lệ'),
  voucherCode: z
    .string()
    .trim()
    .max(50, 'Mã voucher tối đa 50 ký tự')
    .optional(),
  customerNote: z
    .string()
    .trim()
    .max(500, 'Ghi chú tối đa 500 ký tự')
    .optional(),
})

export type CreateBookingFormValues = z.infer<typeof createBookingFormSchema>
