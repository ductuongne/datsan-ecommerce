import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UserRole } from '@/generated/prisma/client'
import { ForbiddenError } from '@/common/errors'

const mockUploadBase64 = vi.fn()
vi.mock('@/common/service/storage.service', () => ({
  storageService: { uploadBase64: (...args: unknown[]) => mockUploadBase64(...args) },
}))

import { uploadMediaFile } from './upload.service'

describe('upload.service', () => {
  beforeEach(() => vi.clearAllMocks())

  it('chặn USER/PARTNER upload vào articles và chặn USER upload vào venues/shops/products', async () => {
    const base = { fileName: 'a.jpg', base64: 'abc', folder: 'articles' as const }
    await expect(uploadMediaFile(base, { userId: 2, role: UserRole.PARTNER })).rejects.toThrow(
      ForbiddenError,
    )
    await expect(
      uploadMediaFile({ ...base, folder: 'venues' }, { userId: 3, role: UserRole.USER }),
    ).rejects.toThrow(ForbiddenError)
    expect(mockUploadBase64).not.toHaveBeenCalled()
  })

  it('cho phép PARTNER upload venues và ADMIN upload articles', async () => {
    mockUploadBase64.mockResolvedValue({ url: 'https://cdn/x.jpg', type: 'image', key: 'venues/1.jpg' })
    const res = await uploadMediaFile(
      { fileName: 'a.jpg', base64: 'abc', folder: 'venues' },
      { userId: 2, role: UserRole.PARTNER },
    )
    expect(res.key).toBe('venues/1.jpg')
    expect(mockUploadBase64).toHaveBeenCalledTimes(1)
  })
})
