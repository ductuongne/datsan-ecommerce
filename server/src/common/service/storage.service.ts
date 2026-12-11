import { PutObjectCommand } from '@aws-sdk/client-s3'
import path from 'path'
import { v4 as uuidv4 } from 'uuid'
import { envConfig } from '@/config/env.config'
import { s3Client } from '@/config/s3.config'
import { AppError } from '@/common/errors'
import { createLogger } from '@/common/logger'

const logger = createLogger('StorageService')

export interface UploadFileInput {
  fileName: string
  fileType?: string
  base64: string
  folder?: string
}

export interface UploadFileResult {
  url: string
  type: 'image' | 'video'
  key: string
}

export class StorageService {
  private readonly bucketName: string

  constructor() {
    this.bucketName = envConfig.S3_BUCKET_NAME || 'sports-uploads'
  }

  async uploadBase64(input: UploadFileInput): Promise<UploadFileResult> {
    if (!input.base64) {
      throw new AppError('Dữ liệu base64 không được để trống', 400)
    }

    let cleanBase64 = input.base64
    let mimeType = input.fileType || ''
    if (input.base64.includes(';base64,')) {
      const parts = input.base64.split(';base64,')
      cleanBase64 = parts[1]
      if (!mimeType) {
        mimeType = parts[0].replace('data:', '')
      }
    }

    const buffer = Buffer.from(cleanBase64, 'base64')
    if (buffer.length === 0) {
      throw new AppError('File rỗng hoặc dữ liệu base64 không hợp lệ', 400)
    }

    const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
    if (buffer.length > MAX_FILE_SIZE) {
      throw new AppError('Kích thước file vượt quá giới hạn cho phép (10MB)', 413)
    }

    let ext = path.extname(input.fileName)
    if (!ext) {
      if (mimeType.includes('png')) ext = '.png'
      else if (mimeType.includes('webp')) ext = '.webp'
      else if (mimeType.includes('mp4')) ext = '.mp4'
      else if (mimeType.includes('quicktime') || mimeType.includes('mov')) ext = '.mov'
      else ext = '.jpg'
    }

    const isVideo =
      mimeType.startsWith('video') ||
      ['.mp4', '.mov', '.webm', '.avi'].includes(ext.toLowerCase())
    const type: 'image' | 'video' = isVideo ? 'video' : 'image'

    const folder = input.folder ? `${input.folder}/` : 'general/'
    const uniqueFileName = `${Date.now()}-${uuidv4()}${ext}`
    const fileKey = `${folder}${uniqueFileName}`

    try {
      const command = new PutObjectCommand({
        Bucket: this.bucketName,
        Key: fileKey,
        Body: buffer,
        ContentType: mimeType || (isVideo ? 'video/mp4' : 'image/jpeg'),
      })
      await s3Client.send(command)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown S3 error'
      logger.error({ err, fileKey }, 'Lỗi khi upload file lên S3 Storage')
      throw new AppError(`Tải file lên cloud thất bại: ${message}`, 500)
    }

    const publicBase = (
      envConfig.S3_PUBLIC_BASE_URL ||
      (envConfig.S3_ENDPOINT || '').replace(/\/s3\/?$/, '') + '/storage/v1/object/public'
    ).replace(/\/$/, '')

    return {
      url: `${publicBase}/${this.bucketName}/${fileKey}`,
      type,
      key: fileKey,
    }
  }
}

export const storageService = new StorageService()