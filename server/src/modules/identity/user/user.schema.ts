import { z } from 'zod'
import { UserRole, UserStatus } from '@/generated/prisma/client'
import { PAGINATION_DEFAULT } from '@/common/constants'
import {
  normalizeLocationName,
  resolveVietnamProvince,
} from '@/common/constants/districts'

const VIETNAM_PHONE_REGEX = /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/

const avatarUrlSchema = z
  .string()
  .trim()
  .max(500, 'URL ảnh đại diện tối đa 500 ký tự')
  .pipe(
    z.url({
      protocol: /^https?$/,
      error: 'URL ảnh đại diện phải sử dụng giao thức http hoặc https',
    }),
  )

export const updateProfileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Họ tên phải có ít nhất 2 ký tự')
      .max(150, 'Họ tên tối đa 150 ký tự')
      .optional(),
    phoneNumber: z
      .string()
      .trim()
      .regex(VIETNAM_PHONE_REGEX, 'Số điện thoại Việt Nam không hợp lệ')
      .optional(),
    avatarUrl: avatarUrlSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (data) => Object.values(data).some((value) => value !== undefined),
    { message: 'Cần cung cấp ít nhất một trường để cập nhật' },
  )

const addressBaseFields = {
  label: z
    .string()
    .trim()
    .min(1, 'Nhãn địa chỉ không được để trống')
    .max(50, 'Nhãn địa chỉ tối đa 50 ký tự')
    .optional(),
  recipientName: z
    .string()
    .trim()
    .min(2, 'Tên người nhận phải có ít nhất 2 ký tự')
    .max(150, 'Tên người nhận tối đa 150 ký tự'),
  phoneNumber: z
    .string()
    .trim()
    .regex(VIETNAM_PHONE_REGEX, 'Số điện thoại Việt Nam không hợp lệ'),
  street: z
    .string()
    .trim()
    .min(2, 'Địa chỉ đường phải có ít nhất 2 ký tự')
    .max(200, 'Địa chỉ đường tối đa 200 ký tự'),
  ward: z
    .string()
    .trim()
    .min(1, 'Phường/xã không được để trống')
    .max(100, 'Phường/xã tối đa 100 ký tự'),
  district: z
    .string()
    .trim()
    .min(1, 'Quận/huyện không được để trống')
    .max(100, 'Quận/huyện tối đa 100 ký tự')
    .transform(normalizeLocationName),
  province: z
    .string()
    .trim()
    .transform((val, ctx) => {
      const resolved = resolveVietnamProvince(val)
      if (!resolved) {
        ctx.addIssue({ code: 'custom', message: 'Tỉnh/thành phố không hợp lệ' })
        return z.NEVER
      }
      return resolved
    }),
}

export const userAddressSchema = z.object({
  id: z.string().trim().min(1).max(100),
  ...addressBaseFields,
  isDefault: z.boolean(),
})

export const createAddressSchema = z
  .object({
    ...addressBaseFields,
    isDefault: z.boolean().optional(),
  })
  .strict()

export const updateAddressSchema = createAddressSchema
  .partial()
  .strict()
  .refine(
    (data) => Object.values(data).some((value) => value !== undefined),
    { message: 'Cần cung cấp ít nhất một trường để cập nhật' },
  )

export const addressIdParamSchema = z.object({
  addressId: z.string().trim().min(1, 'Mã địa chỉ không hợp lệ').max(100),
})

export const userIdParamSchema = z.object({
  id: z.coerce.number().int().positive('ID người dùng phải là số nguyên dương'),
})

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(20),
  role: z.enum(UserRole).optional(),
  status: z.enum(UserStatus).optional(),
  q: z
    .string()
    .trim()
    .max(150, 'Từ khóa tìm kiếm tối đa 150 ký tự')
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
})

export const updateUserRoleSchema = z
  .object({
    role: z.enum(UserRole),
  })
  .strict()

export const updateUserStatusSchema = z
  .object({
    status: z.enum(UserStatus),
    reason: z
      .string()
      .trim()
      .min(1, 'Lý do không được để trống')
      .max(300, 'Lý do tối đa 300 ký tự')
      .optional(),
  })
  .strict()

export type UserAddress = z.infer<typeof userAddressSchema>
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>
export type CreateAddressInput = z.infer<typeof createAddressSchema>
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>
export type AddressIdParam = z.infer<typeof addressIdParamSchema>
export type UserIdParam = z.infer<typeof userIdParamSchema>
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>
