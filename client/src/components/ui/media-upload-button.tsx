'use client'

import { useState, type ChangeEvent } from 'react'
import { Upload } from 'lucide-react'
import { getApiErrorMessage } from '@/lib/api'
import { uploadMediaFile, type UploadFolder } from '@/lib/upload'
import { useToast } from '@/providers/toast-provider'

export interface MediaUploadButtonProps {
  folder: UploadFolder
  label: string
  disabled?: boolean
  onUploaded: (url: string) => void
}

export function MediaUploadButton({
  folder,
  label,
  disabled,
  onUploaded,
}: MediaUploadButtonProps) {
  const { showToast } = useToast()
  const [uploading, setUploading] = useState(false)

  const handleChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const res = await uploadMediaFile(file, folder)
      onUploaded(res.url)
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Tải ảnh lên thất bại'), 'error')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  return (
    <label className="inline-flex h-11 w-fit cursor-pointer items-center gap-2 rounded-md bg-surface-muted px-3 text-label font-bold text-primary hover:bg-surface-muted-hover">
      <Upload className="h-4 w-4" strokeWidth={1.75} />
      <span>{uploading ? 'Đang tải...' : label}</span>
      <input
        type="file"
        accept="image/*"
        className="hidden"
        disabled={disabled || uploading}
        onChange={(e) => void handleChange(e)}
      />
    </label>
  )
}
