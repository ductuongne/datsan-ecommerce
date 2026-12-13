import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config()

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_URL: z.url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),
  ACCESS_TOKEN_SECRET: z.string().min(16, 'ACCESS_TOKEN_SECRET must be at least 16 chars'),
  ACCESS_TOKEN_EXPIRES_IN: z.string().default('1h'),
  REFRESH_TOKEN_SECRET: z.string().min(16, 'REFRESH_TOKEN_SECRET must be at least 16 chars'),
  REFRESH_TOKEN_EXPIRES_IN: z.string().default('7d'),
  RESET_TOKEN_SECRET: z.string().min(16).default('change-this-reset-secret-key-dev'),
  QR_HMAC_SECRET: z.string().min(16).default('change-this-qr-hmac-secret-key-dev'),
  SEPAY_QR_BASE_URL: z.string().default('https://qr.sepay.vn/img'),
  SEPAY_ACCOUNT_NUMBER: z.string().optional(),
  SEPAY_BANK_CODE: z.string().optional(),
  SEPAY_ACCOUNT_NAME: z.string().default('DATSANVN PLATFORM'),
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
  BREVO_SENDER_NAME: z.string().default('DatSanVN'),
})

const parseResult = envSchema.safeParse(process.env)

if (!parseResult.success) {
  console.error('Invalid environment variables in .env:')
  console.error(z.flattenError(parseResult.error).fieldErrors)
  process.exit(1)
}

export const envConfig = parseResult.data
export type EnvConfigType = z.infer<typeof envSchema>