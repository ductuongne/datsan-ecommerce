import { Router, Request, Response } from 'express'
import { z } from 'zod'
import { ForbiddenError } from '@/common/errors'
import { storageService } from '@/common/service/storage.service'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { uploadLimiter } from '@/middlewares/rate-limit.middleware'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { sendSuccess } from '@/middlewares/interceptors/transform.interceptor'

const uploadBodySchema = z.object({
  fileName: z.string().trim().min(1, 'Tên file không được để trống'),
  fileType: z.string().trim().optional(),
  base64: z.string().min(1, 'Nội dung file không được để trống'),
  folder: z
    .enum(['avatars', 'venues', 'shops', 'products', 'reviews', 'chats', 'articles', 'general'])
    .optional()
    .default('general'),
})

const PARTNER_ONLY_FOLDERS = new Set(['venues', 'shops', 'products'])

export const uploadRouter = Router()

uploadRouter.post(
  '/',
  uploadLimiter,
  requireAuth,
  validateRequest({ body: uploadBodySchema }),
  async (req: Request, res: Response) => {
    const { folder } = req.body as { folder: string }
    const role = req.user?.role
    if (folder === 'articles' && role !== 'ADMIN') {
      throw new ForbiddenError(
        'Chỉ quản trị viên mới được tải ảnh lên thư mục bài viết',
      )
    }
    if (
      PARTNER_ONLY_FOLDERS.has(folder) &&
      role !== 'PARTNER' &&
      role !== 'ADMIN'
    ) {
      throw new ForbiddenError(
        'Chỉ đối tác hoặc quản trị viên mới được tải ảnh lên thư mục này',
      )
    }
    const result = await storageService.uploadBase64(req.body)
    return sendSuccess(res, result, 200)
  },
)
