import { PutObjectCommand } from '@aws-sdk/client-s3'
import path from 'path'
import { v4 as uuidv4 } from 'uuid'
import { envConfig } from '@/config/env.config'
import { s3Client } from '@/config/s3.config'
import { AppError } from '@/common/errors'
import { createLogger } from '@/common/logger'

const logger = createLogger('StorageService')

const ALLOWED_UPLOAD_FOLDERS = new Set([
  'avatars',
  'venues',
  'shops',
  'products',
  'reviews',
  'chats',
  'articles',
  'general',
])

interface MediaTypeRule {
  type: 'image' | 'video'
  canonicalExt: string
  allowedExts: readonly string[]
}

const ALLOWED_MIME_TYPES: Record<string, MediaTypeRule> = {
  'image/jpeg': { type: 'image', canonicalExt: '.jpg', allowedExts: ['.jpg', '.jpeg'] },
  'image/png': { type: 'image', canonicalExt: '.png', allowedExts: ['.png'] },
  'image/webp': { type: 'image', canonicalExt: '.webp', allowedExts: ['.webp'] },
  'image/gif': { type: 'image', canonicalExt: '.gif', allowedExts: ['.gif'] },
  'image/avif': { type: 'image', canonicalExt: '.avif', allowedExts: ['.avif'] },
  'video/mp4': { type: 'video', canonicalExt: '.mp4', allowedExts: ['.mp4'] },
  'video/quicktime': { type: 'video', canonicalExt: '.mov', allowedExts: ['.mov'] },
  'video/webm': { type: 'video', canonicalExt: '.webm', allowedExts: ['.webm'] },
}

function normalizeMimeType(raw?: string): string {
  return (raw ?? '').trim().toLowerCase().split(';')[0]?.trim() ?? ''
}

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
    let dataUriMime = ''
    if (input.base64.includes(';base64,')) {
      const parts = input.base64.split(';base64,')
      cleanBase64 = parts[1]
      dataUriMime = normalizeMimeType(parts[0].replace(/^data:/i, ''))
    }

    const inputFileType = normalizeMimeType(input.fileType)
    if (dataUriMime && inputFileType && dataUriMime !== inputFileType) {
      throw new AppError('Định dạng MIME không khớp với dữ liệu tập tin', 400)
    }

    const mimeType = dataUriMime || inputFileType
    if (!mimeType || !Object.prototype.hasOwnProperty.call(ALLOWED_MIME_TYPES, mimeType)) {
      throw new AppError('Định dạng tập tin không được hỗ trợ', 400)
    }

    const mediaRule = ALLOWED_MIME_TYPES[mimeType]
    const rawExt = path.extname(input.fileName || '').toLowerCase()
    if (rawExt && !mediaRule.allowedExts.includes(rawExt)) {
      throw new AppError(
        'Phần mở rộng tập tin không hợp lệ hoặc không khớp với định dạng MIME',
        400,
      )
    }

    const folder = (input.folder ?? 'general').trim()
    if (
      folder.includes('..') ||
      folder.includes('/') ||
      folder.includes('\\') ||
      !ALLOWED_UPLOAD_FOLDERS.has(folder)
    ) {
      throw new AppError('Thư mục lưu trữ không hợp lệ', 400)
    }

    const buffer = Buffer.from(cleanBase64, 'base64')
    if (buffer.length === 0) {
      throw new AppError('File rỗng hoặc dữ liệu base64 không hợp lệ', 400)
    }

    const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
    if (buffer.length > MAX_FILE_SIZE) {
      throw new AppError('Kích thước file vượt quá giới hạn cho phép (10MB)', 413)
    }

    const ext = mediaRule.canonicalExt
    const type: 'image' | 'video' = mediaRule.type
    const uniqueFileName = `${Date.now()}-${uuidv4()}${ext}`
    const fileKey = `${folder}/${uniqueFileName}`

    try {
      const command = new PutObjectCommand({
        Bucket: this.bucketName,
        Key: fileKey,
        Body: buffer,
        ContentType: mimeType,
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