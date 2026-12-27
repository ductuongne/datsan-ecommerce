import { S3Client } from '@aws-sdk/client-s3'
import { envConfig } from './env.config'

const hasCustomEndpoint = Boolean(envConfig.S3_ENDPOINT?.trim())

if (!envConfig.S3_ACCESS_KEY || !envConfig.S3_SECRET_KEY) {
  console.warn('⚠️ S3 credentials chưa được cấu hình đầy đủ trong file .env (Upload cloud sẽ tạm tắt)')
}

export const s3Client = new S3Client({
  region: envConfig.S3_REGION,
  ...(hasCustomEndpoint ? { endpoint: envConfig.S3_ENDPOINT!.trim() } : {}),
  credentials: {
    accessKeyId: envConfig.S3_ACCESS_KEY ?? '',
    secretAccessKey: envConfig.S3_SECRET_KEY ?? '',
  },
  forcePathStyle: hasCustomEndpoint,
})