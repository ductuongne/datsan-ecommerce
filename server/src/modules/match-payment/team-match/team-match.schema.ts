import { z } from 'zod'
import { SkillLevel, SportType } from '@/generated/prisma/client'
import { BOOKING_CONSTANTS, PAGINATION_DEFAULT } from '@/common/constants'
import { resolveVietnamProvince } from '@/common/constants/districts'
import {
  isValidIsoDate,
  timeStringToMinutes,
} from '@/modules/booking-o2o/court/court.schema'

const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/

export const matchIdParamSchema = z.object({
  id: z.coerce.number().int().positive('id phòng ghép đội không hợp lệ'),
})

export const inviteCodeParamSchema = z.object({
  inviteCode: z.string().trim().min(4, 'Mã mời không hợp lệ').max(50),
})

export const createTeamMatchBodySchema = z
  .object({
    hostTeamName: z
      .string()
      .trim()
      .min(2, 'Tên đội tối thiểu 2 ký tự')
      .max(150, 'Tên đội tối đa 150 ký tự'),
    sportType: z.enum(SportType),
    skillLevel: z.enum(SkillLevel),
    province: z.string().trim().min(2, 'Tỉnh/Thành phố không hợp lệ').max(100),
    district: z.string().trim().min(2, 'Quận/Huyện không hợp lệ').max(100),
    matchDate: z
      .string()
      .trim()
      .refine(isValidIsoDate, 'matchDate phải có định dạng YYYY-MM-DD hợp lệ'),
    preferredStartTime: z
      .string()
      .trim()
      .regex(HH_MM_REGEX, 'preferredStartTime phải có định dạng HH:mm'),
    preferredEndTime: z
      .string()
      .trim()
      .regex(HH_MM_REGEX, 'preferredEndTime phải có định dạng HH:mm'),
    hostSlots: z.coerce
      .number()
      .int()
      .min(1, 'Số suất của chủ phòng tối thiểu là 1')
      .max(BOOKING_CONSTANTS.MAX_MATCH_SLOTS - 1),
    targetSlots: z.coerce
      .number()
      .int()
      .min(2, 'Tổng số suất tối thiểu là 2')
      .max(
        BOOKING_CONSTANTS.MAX_MATCH_SLOTS,
        `Tổng số suất tối đa là ${BOOKING_CONSTANTS.MAX_MATCH_SLOTS}`,
      ),
    isPublic: z.boolean().optional().default(true),
    matchDeadline: z.coerce.date(),
  })
  .superRefine((data, ctx) => {
    if (!resolveVietnamProvince(data.province)) {
      ctx.addIssue({
        code: 'custom',
        path: ['province'],
        message: `Tỉnh/Thành phố "${data.province}" không hợp lệ`,
      })
    }

    if (data.targetSlots <= data.hostSlots) {
      ctx.addIssue({
        code: 'custom',
        path: ['targetSlots'],
        message: 'Tổng số suất phải lớn hơn số suất của chủ phòng',
      })
    }

    if (
      timeStringToMinutes(data.preferredEndTime) <=
      timeStringToMinutes(data.preferredStartTime)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['preferredEndTime'],
        message: 'Giờ kết thúc dự kiến phải sau giờ bắt đầu',
      })
    }

    const [y, m, d] = data.matchDate.split('-').map(Number)
    const [hh, mm] = data.preferredStartTime.split(':').map(Number)
    const preferredStartUtcMs = Date.UTC(y, m - 1, d, hh, mm, 0) - 7 * 60 * 60 * 1000
    if (data.matchDeadline.getTime() >= preferredStartUtcMs) {
      ctx.addIssue({
        code: 'custom',
        path: ['matchDeadline'],
        message: 'Hạn chót ghép đội phải trước giờ bắt đầu dự kiến',
      })
    }
  })

export const listPublicMatchesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
  sportType: z.enum(SportType).optional(),
  skillLevel: z.enum(SkillLevel).optional(),
  province: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
  date: z
    .string()
    .trim()
    .refine(isValidIsoDate, 'date phải có định dạng YYYY-MM-DD hợp lệ')
    .optional(),
  neededSlots: z.coerce.number().int().positive().optional(),
})

export const listMyMatchesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
})

export const joinMatchBodySchema = z.object({
  slots: z.coerce
    .number()
    .int()
    .min(1, 'Số suất tham gia tối thiểu là 1')
    .max(BOOKING_CONSTANTS.MAX_MATCH_SLOTS),
})

export const attachBookingBodySchema = z
  .object({
    courtId: z.coerce.number().int().positive('courtId không hợp lệ'),
    bookingDate: z
      .string()
      .trim()
      .refine(isValidIsoDate, 'bookingDate phải có định dạng YYYY-MM-DD hợp lệ')
      .optional(),
    startTime: z
      .string()
      .trim()
      .regex(HH_MM_REGEX, 'startTime phải có định dạng HH:mm'),
    endTime: z
      .string()
      .trim()
      .regex(HH_MM_REGEX, 'endTime phải có định dạng HH:mm'),
    hostVoucherCode: z
      .string()
      .trim()
      .min(3)
      .max(50)
      .transform((v) => v.toUpperCase())
      .optional(),
    sessionId: z.string().trim().max(120).optional(),
    utmSource: z.string().trim().max(100).optional(),
    utmMedium: z.string().trim().max(100).optional(),
    utmCampaign: z.string().trim().max(150).optional(),
  })
  .superRefine((data, ctx) => {
    const durationMin =
      timeStringToMinutes(data.endTime) - timeStringToMinutes(data.startTime)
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
        message:
          'Thời lượng đặt sân tối thiểu 30 phút và phải là bội số của 30 phút',
      })
    }
  })

export const applyShareVoucherBodySchema = z.object({
  voucherCode: z
    .string()
    .trim()
    .min(3, 'Mã voucher tối thiểu 3 ký tự')
    .max(50, 'Mã voucher tối đa 50 ký tự')
    .transform((v) => v.toUpperCase()),
})

export type CreateTeamMatchBodyInput = z.infer<typeof createTeamMatchBodySchema>
export type ListPublicMatchesQueryInput = z.infer<typeof listPublicMatchesQuerySchema>
export type ListMyMatchesQueryInput = z.infer<typeof listMyMatchesQuerySchema>
export type JoinMatchBodyInput = z.infer<typeof joinMatchBodySchema>
export type AttachBookingBodyInput = z.infer<typeof attachBookingBodySchema>
export type ApplyShareVoucherBodyInput = z.infer<typeof applyShareVoucherBodySchema>
