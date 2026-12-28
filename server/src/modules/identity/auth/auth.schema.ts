import { z } from 'zod'

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Email không hợp lệ')
  .max(255, 'Email tối đa 255 ký tự')

const passwordSchema = z
  .string()
  .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
  .max(72, 'Mật khẩu tối đa 72 ký tự')
  .refine(
    (val) => Buffer.byteLength(val, 'utf8') <= 72,
    'Mật khẩu tối đa 72 byte (UTF-8)',
  )

const otpSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Mã OTP phải gồm đúng 6 chữ số')

const vietnamPhoneRegex = /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/

export const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Họ tên phải có ít nhất 2 ký tự')
    .max(150, 'Họ tên tối đa 150 ký tự'),
  email: emailSchema,
  phoneNumber: z
    .string()
    .trim()
    .regex(vietnamPhoneRegex, 'Số điện thoại Việt Nam không hợp lệ'),
  password: passwordSchema,
  referralCode: z
    .string()
    .trim()
    .max(50, 'Mã giới thiệu tối đa 50 ký tự')
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
  acceptedPolicy: z.boolean().refine((val) => val === true, {
    message: 'Vui lòng đồng ý với Chính sách bảo mật trước khi đăng ký',
  }),
})

export const verifyRegisterOtpSchema = z.object({
  email: emailSchema,
  otp: otpSchema,
})

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, 'Vui lòng nhập mật khẩu')
    .max(72, 'Mật khẩu tối đa 72 ký tự')
    .refine(
      (val) => Buffer.byteLength(val, 'utf8') <= 72,
      'Mật khẩu tối đa 72 byte (UTF-8)',
    ),
})

export const forgotPasswordSchema = z.object({
  email: emailSchema,
})

export const verifyOtpSchema = z.object({
  email: emailSchema,
  otp: otpSchema,
})

export const resetPasswordSchema = z.object({
  resetToken: z.string().trim().min(1, 'Thiếu token đặt lại mật khẩu'),
  newPassword: passwordSchema,
})

export const changePasswordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, 'Vui lòng nhập mật khẩu hiện tại')
    .max(72, 'Mật khẩu tối đa 72 ký tự')
    .refine(
      (val) => Buffer.byteLength(val, 'utf8') <= 72,
      'Mật khẩu tối đa 72 byte (UTF-8)',
    ),
  newPassword: passwordSchema,
})

export type RegisterInput = z.infer<typeof registerSchema>
export type VerifyRegisterOtpInput = z.infer<typeof verifyRegisterOtpSchema>
export type LoginInput = z.infer<typeof loginSchema>
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>
