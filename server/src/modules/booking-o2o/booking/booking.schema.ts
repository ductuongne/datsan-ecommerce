import { z } from 'zod'
import { BookingStatus, PaymentStatus, SportType } from '@/generated/prisma/client'
import { PAGINATION_DEFAULT } from '@/common/constants'
import {
  isValidIsoDate,
  timeStringToMinutes,
} from '@/modules/booking-o2o/court/court.schema'

const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/

export const bookingIdParamSchema = z.object({
  id: z.coerce.number().int().positive('id lịch đặt sân không hợp lệ'),
})

export const venueIdParamSchema = z.object({
  venueId: z.coerce.number().int().positive('venueId không hợp lệ'),
})

export const createBookingBodySchema = z
  .object({
    courtId: z.coerce.number().int().positive('courtId không hợp lệ'),
    bookingDate: z
      .string()
      .trim()
      .refine(isValidIsoDate, 'bookingDate phải có định dạng YYYY-MM-DD hợp lệ'),
    startTime: z
      .string()
      .trim()
      .regex(HH_MM_REGEX, 'startTime phải có định dạng HH:mm'),
    endTime: z
      .string()
      .trim()
      .regex(HH_MM_REGEX, 'endTime phải có định dạng HH:mm'),
    voucherCode: z
      .string()
      .trim()
      .min(3, 'Mã voucher tối thiểu 3 ký tự')
      .max(50, 'Mã voucher tối đa 50 ký tự')
      .transform((v) => v.toUpperCase())
      .optional(),
    customerNote: z.string().trim().max(500).optional(),
    sessionId: z.string().trim().max(120).optional(),
    utmSource: z.string().trim().max(100).optional(),
    utmMedium: z.string().trim().max(100).optional(),
    utmCampaign: z.string().trim().max(150).optional(),
  })
  .superRefine((data, ctx) => {
    const startMin = timeStringToMinutes(data.startTime)
    const endMin = timeStringToMinutes(data.endTime)
    const durationMin = endMin - startMin
    if (durationMin <= 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['endTime'],
        message: 'Giờ kết thúc phải sau giờ bắt đầu',
      })
      return
    }
    if (durationMin < 30 || durationMin % 30 !== 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['endTime'],
        message: 'Thời lượng đặt sân tối thiểu 30 phút và phải là bội số của 30 phút',
      })
    }
  })

export const cancelBookingBodySchema = z.object({
  reason: z.string().trim().max(500).optional(),
})

export const forceCancelBookingBodySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Lý do hủy lịch tối thiểu 3 ký tự')
    .max(500, 'Lý do hủy lịch tối đa 500 ký tự'),
})

export const checkinBodySchema = z.object({
  qrToken: z
    .string()
    .trim()
    .min(10, 'Mã QR check-in không hợp lệ')
    .max(2000, 'Mã QR check-in không hợp lệ'),
})

export const listMyBookingsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
  status: z.enum(BookingStatus).optional(),
  search: z.string().trim().max(50).optional(),
})

export const listVenueBookingsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
  date: z
    .string()
    .trim()
    .refine(isValidIsoDate, 'date phải có định dạng YYYY-MM-DD hợp lệ')
    .optional(),
  status: z.enum(BookingStatus).optional(),
  courtId: z.coerce.number().int().positive('courtId không hợp lệ').optional(),
  search: z.string().trim().max(100).optional(),
})

export type BookingIdParamInput = z.infer<typeof bookingIdParamSchema>
export type VenueIdParamInput = z.infer<typeof venueIdParamSchema>
export type CreateBookingBodyInput = z.infer<typeof createBookingBodySchema>
export type CancelBookingBodyInput = z.infer<typeof cancelBookingBodySchema>
export type ForceCancelBookingBodyInput = z.infer<typeof forceCancelBookingBodySchema>
export type CheckinBodyInput = z.infer<typeof checkinBodySchema>
export type ListMyBookingsQueryInput = z.infer<typeof listMyBookingsQuerySchema>
export type ListVenueBookingsQueryInput = z.infer<typeof listVenueBookingsQuerySchema>

const emptyToUndefined = (val: unknown): unknown =>
  typeof val === 'string' && val.trim() === '' ? undefined : val

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/

const createVnDateQuerySchema = (boundary: 'start' | 'end') =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .transform((raw, ctx): Date => {
        if (DATE_ONLY_REGEX.test(raw)) {
          const check = new Date(`${raw}T00:00:00.000Z`)
          if (Number.isNaN(check.getTime()) || !check.toISOString().startsWith(raw)) {
            ctx.addIssue({ code: 'custom', message: 'Ngày không hợp lệ' })
            return z.NEVER
          }
          const suffix =
            boundary === 'start' ? 'T00:00:00.000+07:00' : 'T23:59:59.999+07:00'
          return new Date(`${raw}${suffix}`)
        }
        const parsed = new Date(raw)
        if (!Number.isNaN(parsed.getTime())) return parsed
        ctx.addIssue({
          code: 'custom',
          message: 'Định dạng thời gian không hợp lệ (YYYY-MM-DD hoặc ISO 8601)',
        })
        return z.NEVER
      })
      .optional(),
  )

export const listAdminBookingsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
    limit: z.coerce
      .number()
      .int()
      .positive()
      .max(PAGINATION_DEFAULT.MAX_LIMIT)
      .default(20),
    status: z.preprocess(emptyToUndefined, z.enum(BookingStatus).optional()),
    paymentStatus: z.preprocess(emptyToUndefined, z.enum(PaymentStatus).optional()),
    sportType: z.preprocess(emptyToUndefined, z.enum(SportType).optional()),
    district: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    venueId: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().positive('venueId không hợp lệ').optional(),
    ),
    utmSource: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    search: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    from: createVnDateQuerySchema('start'),
    to: createVnDateQuerySchema('end'),
  })
  .refine((data) => !(data.from && data.to && data.from > data.to), {
    message: 'Ngày bắt đầu (from) phải nhỏ hơn hoặc bằng ngày kết thúc (to)',
    path: ['from'],
  })

export type ListAdminBookingsQueryInput = z.infer<typeof listAdminBookingsQuerySchema>
