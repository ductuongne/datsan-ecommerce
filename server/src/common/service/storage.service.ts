import { PutObjectCommand } from '@aws-sdk/client-s3'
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
  'returns',
  'chats',
  'articles',
  'general',
])

const ALLOWED_MEDIA_BY_MIME: Record<
  string,
  { ext: string; type: 'image' | 'video' }
> = {
  'image/jpeg': { ext: '.jpg', type: 'image' },
  'image/png': { ext: '.png', type: 'image' },
  'image/webp': { ext: '.webp', type: 'image' },
  'image/gif': { ext: '.gif', type: 'image' },
  'video/mp4': { ext: '.mp4', type: 'video' },
  'video/quicktime': { ext: '.mov', type: 'video' },
  'video/webm': { ext: '.webm', type: 'video' },
}

const ALLOWED_MP4_BRANDS = new Set([
  'isom',
  'iso2',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'avc1',
  'M4V ',
  'dash',
  'MSNV',
  'f4v ',
])

function detectMimeFromMagicBytes(buffer: Buffer): string | null {
  if (buffer.length < 12) return null
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg'
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png'
  }
  const header6 = buffer.subarray(0, 6).toString('ascii')
  if (header6 === 'GIF87a' || header6 === 'GIF89a') {
    return 'image/gif'
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return 'video/webm'
  }
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii')
    if (brand === 'qt  ') return 'video/quicktime'
    if (ALLOWED_MP4_BRANDS.has(brand)) return 'video/mp4'
    return null
  }
  return null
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
    if (input.base64.includes(';base64,')) {
      const parts = input.base64.split(';base64,')
      cleanBase64 = parts[1]
    }

    const buffer = Buffer.from(cleanBase64, 'base64')
    if (buffer.length === 0) {
      throw new AppError('File rỗng hoặc dữ liệu base64 không hợp lệ', 400)
    }

    const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
    if (buffer.length > MAX_FILE_SIZE) {
      throw new AppError('Kích thước file vượt quá giới hạn cho phép (10MB)', 413)
    }

    const detectedMime = detectMimeFromMagicBytes(buffer)
    if (!detectedMime || !ALLOWED_MEDIA_BY_MIME[detectedMime]) {
      throw new AppError(
        'Định dạng file không được hỗ trợ. Chỉ chấp nhận ảnh (JPEG, PNG, WEBP, GIF) và video (MP4, MOV, WEBM)',
        415,
      )
    }

    const { ext, type } = ALLOWED_MEDIA_BY_MIME[detectedMime]
    const sanitizedFolder = (input.folder ?? 'general').trim()
    if (
      sanitizedFolder.includes('..') ||
      sanitizedFolder.includes('/') ||
      sanitizedFolder.includes('\\') ||
      !ALLOWED_UPLOAD_FOLDERS.has(sanitizedFolder)
    ) {
      throw new AppError('Thư mục lưu trữ không hợp lệ', 400)
    }
    const uniqueFileName = `${Date.now()}-${uuidv4()}${ext}`
    const fileKey = `${sanitizedFolder}/${uniqueFileName}`

    try {
      const command = new PutObjectCommand({
        Bucket: this.bucketName,
        Key: fileKey,
        Body: buffer,
        ContentType: detectedMime,
      })
      await s3Client.send(command)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown S3 error'
      logger.error({ err, fileKey }, 'Lỗi khi upload file lên S3 Storage')
      throw new AppError(`Tải file lên cloud thất bại: ${message}`, 500)
    }

    const includeBucket = envConfig.S3_PUBLIC_URL_INCLUDE_BUCKET ?? true
    let url: string
    if (envConfig.S3_PUBLIC_BASE_URL?.trim()) {
      const publicBase = envConfig.S3_PUBLIC_BASE_URL.trim().replace(/\/+$/, '')
      url = includeBucket
        ? `${publicBase}/${this.bucketName}/${fileKey}`
        : `${publicBase}/${fileKey}`
    } else if (envConfig.S3_ENDPOINT?.trim()) {
      const normalizedEndpoint = envConfig.S3_ENDPOINT.trim()
        .replace(/\/storage\/v1(?:\/s3)?\/?$/i, '')
        .replace(/\/s3\/?$/i, '')
        .replace(/\/+$/, '')
      const fallbackBase = `${normalizedEndpoint}/storage/v1/object/public`
      url = `${fallbackBase}/${this.bucketName}/${fileKey}`
    } else {
      url = `https://${this.bucketName}.s3.${envConfig.S3_REGION}.amazonaws.com/${fileKey}`
    }

    return { url, type, key: fileKey }
  }
}

export const storageService = new StorageService()