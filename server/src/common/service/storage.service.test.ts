import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AppError } from '@/common/errors'

const mockSend = vi.fn().mockResolvedValue({})

const { mockEnv } = vi.hoisted(() => ({
  mockEnv: {
    S3_BUCKET_NAME: 'test-bucket',
    S3_PUBLIC_BASE_URL: 'https://cdn.example.com/public' as string | undefined,
    S3_PUBLIC_URL_INCLUDE_BUCKET: true as boolean | undefined,
    S3_ENDPOINT: 'https://s3.example.com' as string | undefined,
    S3_REGION: 'ap-southeast-1',
  },
}))

vi.mock('@/config/env.config', () => ({
  envConfig: mockEnv,
}))

vi.mock('@/config/s3.config', () => ({
  s3Client: {
    send: (...args: unknown[]) => mockSend(...args),
  },
}))

import { StorageService } from './storage.service'

const JPEG_BASE64 = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]).toString('base64')

const MP4_BASE64 = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32,
]).toString('base64')

const TEXT_BASE64 = Buffer.from('<script>alert(1)</script>').toString('base64')

describe('StorageService.uploadBase64', () => {
  let service: StorageService

  beforeEach(() => {
    vi.clearAllMocks()
    mockEnv.S3_BUCKET_NAME = 'test-bucket'
    mockEnv.S3_PUBLIC_BASE_URL = 'https://cdn.example.com/public'
    mockEnv.S3_PUBLIC_URL_INCLUDE_BUCKET = true
    mockEnv.S3_ENDPOINT = 'https://s3.example.com'
    mockEnv.S3_REGION = 'ap-southeast-1'
    service = new StorageService()
  })

  it('chặn file HTML và SVG (nguy cơ Stored XSS) kể cả khi giả mạo fileType', async () => {
    await expect(
      service.uploadBase64({
        fileName: 'xss.html',
        fileType: 'text/html',
        base64: `data:text/html;base64,${TEXT_BASE64}`,
        folder: 'avatars',
      }),
    ).rejects.toThrow(AppError)

    await expect(
      service.uploadBase64({
        fileName: 'xss.svg',
        fileType: 'image/jpeg',
        base64: `data:image/svg+xml;base64,${TEXT_BASE64}`,
        folder: 'venues',
      }),
    ).rejects.toThrow(AppError)

    expect(mockSend).not.toHaveBeenCalled()
  })

  it('chặn path traversal và folder ngoài whitelist', async () => {
    for (const badFolder of ['../other', 'venues/../../etc', 'venues/sub', 'unknown']) {
      await expect(
        service.uploadBase64({
          fileName: 'photo.jpg',
          fileType: 'image/jpeg',
          base64: JPEG_BASE64,
          folder: badFolder,
        }),
      ).rejects.toThrow(AppError)
    }

    expect(mockSend).not.toHaveBeenCalled()
  })

  it('upload ảnh và video hợp lệ dựa trên magic bytes với canonical extension và ContentType đúng', async () => {
    const imgRes = await service.uploadBase64({
      fileName: 'avatar.jpeg',
      fileType: 'image/jpeg',
      base64: `data:image/jpeg;base64,${JPEG_BASE64}`,
      folder: 'avatars',
    })

    expect(imgRes.type).toBe('image')
    expect(imgRes.key).toMatch(/^avatars\/\d+-[a-f0-9-]+\.jpg$/)
    expect(imgRes.url).toBe(`https://cdn.example.com/public/test-bucket/${imgRes.key}`)

    const vidRes = await service.uploadBase64({
      fileName: 'clip.mp4',
      fileType: 'video/mp4',
      base64: MP4_BASE64,
      folder: 'reviews',
    })

    expect(vidRes.type).toBe('video')
    expect(vidRes.key).toMatch(/^reviews\/\d+-[a-f0-9-]+\.mp4$/)
    expect(mockSend).toHaveBeenCalledTimes(2)
  })

  it('hỗ trợ S3_PUBLIC_URL_INCLUDE_BUCKET = false (R2/CloudFront) và AWS S3 native không có endpoint', async () => {
    mockEnv.S3_PUBLIC_BASE_URL = 'https://cdn.example.com/'
    mockEnv.S3_PUBLIC_URL_INCLUDE_BUCKET = false
    const cdnRes = await service.uploadBase64({
      fileName: 'photo.jpg',
      fileType: 'image/jpeg',
      base64: JPEG_BASE64,
      folder: 'venues',
    })
    expect(cdnRes.url).toBe(`https://cdn.example.com/${cdnRes.key}`)

    mockEnv.S3_PUBLIC_BASE_URL = undefined
    mockEnv.S3_ENDPOINT = undefined
    const awsRes = await service.uploadBase64({
      fileName: 'photo.jpg',
      fileType: 'image/jpeg',
      base64: JPEG_BASE64,
      folder: 'venues',
    })
    expect(awsRes.url).toBe(
      `https://test-bucket.s3.ap-southeast-1.amazonaws.com/${awsRes.key}`,
    )
  })

  it('không lặp /storage/v1 khi suy diễn public URL từ Supabase S3_ENDPOINT', async () => {
    mockEnv.S3_PUBLIC_BASE_URL = undefined
    mockEnv.S3_BUCKET_NAME = 'sports-uploads'
    mockEnv.S3_ENDPOINT = 'https://demo.storage.supabase.co/storage/v1/s3'
    const supabaseService = new StorageService()

    const res = await supabaseService.uploadBase64({
      fileName: 'proof.jpg',
      fileType: 'image/jpeg',
      base64: JPEG_BASE64,
      folder: 'returns',
    })

    expect(res.url).toBe(
      `https://demo.storage.supabase.co/storage/v1/object/public/sports-uploads/${res.key}`,
    )

    mockEnv.S3_ENDPOINT = 'https://demo.storage.supabase.co/storage/v1/s3/'
    const trailingRes = await supabaseService.uploadBase64({
      fileName: 'proof.jpg',
      fileType: 'image/jpeg',
      base64: JPEG_BASE64,
      folder: 'returns',
    })

    expect(trailingRes.url).toBe(
      `https://demo.storage.supabase.co/storage/v1/object/public/sports-uploads/${trailingRes.key}`,
    )

    mockEnv.S3_ENDPOINT = 'https://demo.storage.supabase.co/storage/v1'
    const noS3SuffixRes = await supabaseService.uploadBase64({
      fileName: 'proof.jpg',
      fileType: 'image/jpeg',
      base64: JPEG_BASE64,
      folder: 'returns',
    })

    expect(noS3SuffixRes.url).toBe(
      `https://demo.storage.supabase.co/storage/v1/object/public/sports-uploads/${noS3SuffixRes.key}`,
    )
  })
})
