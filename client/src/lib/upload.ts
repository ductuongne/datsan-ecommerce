import { apiFetch } from './api'

export type UploadFolder =
  | 'avatars'
  | 'venues'
  | 'shops'
  | 'products'
  | 'reviews'
  | 'returns'
  | 'chats'
  | 'articles'
  | 'general'

export interface UploadResult {
  url: string
  type: 'image' | 'video'
  key: string
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('Không thể đọc dữ liệu tập tin'))
      }
    }
    reader.onerror = () => reject(new Error('Đọc tập tin thất bại'))
    reader.readAsDataURL(file)
  })
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

export async function uploadMediaFile(
  file: File,
  folder: UploadFolder = 'general',
): Promise<UploadResult> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Kích thước tập tin vượt quá giới hạn 10MB')
  }
  const base64 = await readFileAsBase64(file)
  const response = await apiFetch<UploadResult>('/common/upload', {
    method: 'POST',
    body: {
      fileName: file.name,
      ...(file.type ? { fileType: file.type } : {}),
      base64,
      folder,
    },
  })
  return response.data
}
