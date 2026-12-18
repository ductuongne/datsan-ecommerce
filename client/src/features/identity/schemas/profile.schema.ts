import { z } from 'zod'

const VIETNAM_PHONE_REGEX = /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/

export const updateProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Họ tên phải có ít nhất 2 ký tự')
    .max(150, 'Họ tên tối đa 150 ký tự'),
  phoneNumber: z
    .string()
    .trim()
    .regex(VIETNAM_PHONE_REGEX, 'Số điện thoại Việt Nam không hợp lệ'),
})

export const addressSchema = z.object({
  label: z.string().trim().max(50, 'Nhãn địa chỉ tối đa 50 ký tự').optional(),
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
    .min(1, 'Vui lòng nhập Phường / Xã')
    .max(100, 'Phường / Xã tối đa 100 ký tự'),
  district: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập Quận / Huyện')
    .max(100, 'Quận / Huyện tối đa 100 ký tự'),
  province: z.string().trim().min(2, 'Vui lòng chọn Tỉnh / Thành phố'),
  isDefault: z.boolean().optional(),
})
