import { z } from 'zod'

export const uploadBodySchema = z.object({
  fileName: z.string().trim().min(1, 'Tên file không được để trống'),
  fileType: z.string().trim().optional(),
  base64: z.string().min(1, 'Nội dung file không được để trống'),
  folder: z
    .enum([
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
    .optional()
    .default('general'),
})

export type UploadBodyInput = z.infer<typeof uploadBodySchema>
