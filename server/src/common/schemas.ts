import { z } from 'zod'

const SAFE_LOCAL_IMAGE_PATH =
  /^\/images\/[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/

export const httpUrlSchema = (
  message = 'URL phải sử dụng giao thức http hoặc https',
  max = 500,
) =>
  z
    .string()
    .trim()
    .max(max, `URL tối đa ${max} ký tự`)
    .refine(
      (val) => {
        if (SAFE_LOCAL_IMAGE_PATH.test(val) && !val.includes('..')) return true
        try {
          const parsed = new URL(val)
          return parsed.protocol === 'http:' || parsed.protocol === 'https:'
        } catch {
          return false
        }
      },
      { message },
    )

const VIETNAM_PHONE_REGEX = /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/

export function normalizeVietnamPhone(phone: string): string {
  const trimmed = phone.trim()
  return trimmed.startsWith('+84') ? `0${trimmed.slice(3)}` : trimmed
}

export const vietnamPhoneSchema = z
  .string()
  .trim()
  .regex(VIETNAM_PHONE_REGEX, 'Số điện thoại Việt Nam không hợp lệ')
  .transform(normalizeVietnamPhone)
