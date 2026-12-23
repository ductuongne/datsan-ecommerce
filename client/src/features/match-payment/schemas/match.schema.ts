import { z } from 'zod'
import type { MatchStatus, SkillLevel } from '@/types/match'

export const SKILL_LEVEL_LABELS: Record<SkillLevel, string> = {
  NEWBIE: 'Mới chơi',
  INTERMEDIATE: 'Trung bình',
  ADVANCED: 'Nâng cao',
  ALL_LEVELS: 'Mọi trình độ',
}

export const SKILL_LEVEL_OPTIONS: ReadonlyArray<{ value: SkillLevel; label: string }> = [
  { value: 'ALL_LEVELS', label: 'Mọi trình độ' },
  { value: 'NEWBIE', label: 'Mới chơi' },
  { value: 'INTERMEDIATE', label: 'Trung bình' },
  { value: 'ADVANCED', label: 'Nâng cao' },
]

export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  WAITING_OPPONENT: 'Đang tìm người',
  MATCHED: 'Đã đủ người',
  EXPIRED: 'Đã hết hạn',
  CANCELLED: 'Đã hủy',
}

const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/

export const createTeamMatchSchema = z
  .object({
    hostTeamName: z
      .string()
      .trim()
      .min(2, 'Tên đội tối thiểu 2 ký tự')
      .max(150, 'Tên đội tối đa 150 ký tự'),
    sportType: z.enum([
      'FOOTBALL',
      'BADMINTON',
      'PICKLEBALL',
      'TENNIS',
      'BASKETBALL',
      'VOLLEYBALL',
    ]),
    skillLevel: z.enum(['NEWBIE', 'INTERMEDIATE', 'ADVANCED', 'ALL_LEVELS']),
    province: z.string().trim().min(2, 'Vui lòng chọn tỉnh / thành phố').max(100),
    district: z.string().trim().min(2, 'Vui lòng nhập quận / huyện').max(100),
    matchDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày thi đấu không hợp lệ'),
    preferredStartTime: z.string().regex(HH_MM_REGEX, 'Giờ bắt đầu không hợp lệ'),
    preferredEndTime: z.string().regex(HH_MM_REGEX, 'Giờ kết thúc không hợp lệ'),
    hostSlots: z.coerce.number().int().min(1, 'Tối thiểu 1 suất').max(29, 'Tối đa 29 suất'),
    targetSlots: z.coerce.number().int().min(2, 'Tối thiểu 2 suất').max(30, 'Tối đa 30 suất'),
    isPublic: z.boolean(),
    matchDeadline: z.string().min(1, 'Vui lòng chọn hạn chót ghép đội'),
  })
  .superRefine((data, ctx) => {
    if (data.targetSlots <= data.hostSlots) {
      ctx.addIssue({
        code: 'custom',
        path: ['targetSlots'],
        message: 'Tổng số suất phải lớn hơn số suất của chủ phòng',
      })
    }
    if (data.preferredEndTime <= data.preferredStartTime) {
      ctx.addIssue({
        code: 'custom',
        path: ['preferredEndTime'],
        message: 'Giờ kết thúc phải sau giờ bắt đầu',
      })
    }
    const hasTzSuffix = /(?:Z|[+-]\d{2}:\d{2})$/.test(data.matchDeadline)
    const normalizedDeadline = hasTzSuffix
      ? data.matchDeadline
      : `${data.matchDeadline}:00+07:00`
    const deadlineMs = new Date(normalizedDeadline).getTime()
    const startMs = new Date(`${data.matchDate}T${data.preferredStartTime}:00+07:00`).getTime()
    if (Number.isNaN(deadlineMs) || (!Number.isNaN(startMs) && deadlineMs >= startMs)) {
      ctx.addIssue({
        code: 'custom',
        path: ['matchDeadline'],
        message: 'Hạn chót ghép đội phải trước giờ bắt đầu dự kiến',
      })
    }
  })

export type CreateTeamMatchFormValues = z.infer<typeof createTeamMatchSchema>
