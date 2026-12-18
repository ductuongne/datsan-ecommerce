import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AppError } from '@/common/errors'

const mockSend = vi.fn().mockResolvedValue({})

vi.mock('@/config/env.config', () => ({
  envConfig: {
    S3_BUCKET_NAME: 'test-bucket',
    S3_PUBLIC_BASE_URL: 'https://cdn.example.com/public',
    S3_ENDPOINT: 'https://s3.example.com',
  },
}))

vi.mock('@/config/s3.config', () => ({
  s3Client: {
    send: (...args: unknown[]) => mockSend(...args),
  },
}))

import { StorageService } from './storage.service'

const SAMPLE_BASE64 = Buffer.from('fake-media-bytes').toString('base64')

describe('StorageService.uploadBase64', () => {
  let service: StorageService

  beforeEach(() => {
    vi.clearAllMocks()
    service = new StorageService()
  })

  it('chặn file HTML và SVG (nguy cơ Stored XSS)', async () => {
    await expect(
      service.uploadBase64({
        fileName: 'xss.html',
        fileType: 'text/html',
        base64: `data:text/html;base64,${SAMPLE_BASE64}`,
        folder: 'avatars',
      }),
    ).rejects.toThrow(AppError)

    await expect(
      service.uploadBase64({
        fileName: 'xss.svg',
        fileType: 'image/svg+xml',
        base64: `data:image/svg+xml;base64,${SAMPLE_BASE64}`,
        folder: 'venues',
      }),
    ).rejects.toThrow(AppError)

    expect(mockSend).not.toHaveBeenCalled()
  })

  it('chặn extension không khớp với MIME hoặc mismatch giữa data URI và fileType', async () => {
    await expect(
      service.uploadBase64({
        fileName: 'evil.svg',
        fileType: 'image/jpeg',
        base64: SAMPLE_BASE64,
        folder: 'avatars',
      }),
    ).rejects.toThrow(AppError)

    await expect(
      service.uploadBase64({
        fileName: 'photo.jpg',
        fileType: 'image/jpeg',
        base64: `data:image/png;base64,${SAMPLE_BASE64}`,
        folder: 'avatars',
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
          base64: SAMPLE_BASE64,
          folder: badFolder,
        }),
      ).rejects.toThrow(AppError)
    }

    expect(mockSend).not.toHaveBeenCalled()
  })

  it('upload ảnh và video hợp lệ với canonical extension và ContentType đúng', async () => {
    const imgRes = await service.uploadBase64({
      fileName: 'avatar.jpeg',
      fileType: 'image/jpeg',
      base64: `data:image/jpeg;base64,${SAMPLE_BASE64}`,
      folder: 'avatars',
    })

    expect(imgRes.type).toBe('image')
    expect(imgRes.key).toMatch(/^avatars\/\d+-[a-f0-9-]+\.jpg$/)
    expect(imgRes.url).toBe(`https://cdn.example.com/public/test-bucket/${imgRes.key}`)

    const vidRes = await service.uploadBase64({
      fileName: 'clip.mp4',
      fileType: 'video/mp4',
      base64: SAMPLE_BASE64,
      folder: 'reviews',
    })

    expect(vidRes.type).toBe('video')
    expect(vidRes.key).toMatch(/^reviews\/\d+-[a-f0-9-]+\.mp4$/)
    expect(mockSend).toHaveBeenCalledTimes(2)
  })
})
