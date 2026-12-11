import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config()

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  CLIENT_URL: z.url().default('http://localhost:3001'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL là bắt buộc'),
  REDIS_URL: z.string().min(1, 'REDIS_URL là bắt buộc'),

  ACCESS_TOKEN_SECRET: z.string().min(16, 'ACCESS_TOKEN_SECRET tối thiểu 16 ký tự'),
  ACCESS_TOKEN_EXPIRES_IN: z.string().default('1h'),
  REFRESH_TOKEN_SECRET: z.string().min(16, 'REFRESH_TOKEN_SECRET tối thiểu 16 ký tự'),
  REFRESH_TOKEN_EXPIRES_IN: z.string().default('7d'),
  RESET_TOKEN_SECRET: z.string().min(16).default('change-this-reset-secret-key-dev'),

  SEPAY_QR_BASE_URL: z.string().default('https://qr.sepay.vn/img'),
  SEPAY_ACCOUNT_NUMBER: z.string().optional(),
  SEPAY_BANK_CODE: z.string().optional(),
  SEPAY_ACCOUNT_NAME: z.string().default('SPORTS PLATFORM'),
  SEPAY_WEBHOOK_SECRET: z.string().optional(),

  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('ap-southeast-1'),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  S3_BUCKET_NAME: z.string().default('sports-uploads'),
  S3_PUBLIC_BASE_URL: z.string().optional(),

  MAIL_USER: z.string().optional(),
  MAIL_PASS: z.string().optional(),
  BREVO_API_KEY: z.string().optional(),
  BREVO_SENDER_EMAIL: z.string().optional(),
  BREVO_SENDER_NAME: z.string().default('SportBooking Platform'),
})

const parseResult = envSchema.safeParse(process.env)

if (!parseResult.success) {
  console.error('❌ Biến môi trường trong .env không hợp lệ:')
  console.error(z.flattenError(parseResult.error).fieldErrors)
  process.exit(1)
}

export const envConfig = parseResult.data
export type EnvConfigType = z.infer<typeof envSchema>