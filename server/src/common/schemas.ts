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
