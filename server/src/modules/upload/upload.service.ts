import { UserRole } from '@/generated/prisma/client'
import { ForbiddenError } from '@/common/errors'
import { storageService } from '@/common/service/storage.service'
import type { UploadBodyInput } from './upload.schema'

const PARTNER_ONLY_FOLDERS = new Set(['venues', 'shops', 'products'])

export async function uploadMediaFile(
  input: UploadBodyInput,
  actor: { userId: number; role: UserRole },
) {
  if (input.folder === 'articles' && actor.role !== UserRole.ADMIN) {
    throw new ForbiddenError(
      'Chỉ quản trị viên mới được tải ảnh lên thư mục bài viết',
    )
  }
  if (
    PARTNER_ONLY_FOLDERS.has(input.folder) &&
    actor.role !== UserRole.PARTNER &&
    actor.role !== UserRole.ADMIN
  ) {
    throw new ForbiddenError(
      'Chỉ đối tác hoặc quản trị viên mới được tải ảnh lên thư mục này',
    )
  }
  return storageService.uploadBase64(input)
}
