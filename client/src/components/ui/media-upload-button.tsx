'use client'

import { useState, type ChangeEvent } from 'react'
import { Upload } from 'lucide-react'
import { getApiErrorMessage } from '@/lib/api'
import { uploadMediaFile, type UploadFolder, type UploadResult } from '@/lib/upload'
import { useToast } from '@/providers/toast-provider'

export interface MediaUploadButtonProps {
  folder: UploadFolder
  label: string
  disabled?: boolean
  accept?: string
  errorMessage?: string
  onUploadingChange?: (uploading: boolean) => void
  onUploaded?: (url: string) => void
  onUploadedFile?: (result: UploadResult) => void
}

export function MediaUploadButton({
  folder,
  label,
  disabled,
  accept = 'image/*',
  errorMessage = 'Tải tệp lên thất bại',
  onUploadingChange,
  onUploaded,
  onUploadedFile,
}: MediaUploadButtonProps) {
  const { showToast } = useToast()
  const [uploading, setUploading] = useState(false)

  const handleChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    onUploadingChange?.(true)
    try {
      const res = await uploadMediaFile(file, folder)
      onUploaded?.(res.url)
      onUploadedFile?.(res)
    } catch (err) {
      showToast(getApiErrorMessage(err, errorMessage), 'error')
    } finally {
      setUploading(false)
      onUploadingChange?.(false)
      e.target.value = ''
    }
  }

  return (
    <label
      className={
        disabled || uploading
          ? 'inline-flex h-11 w-fit cursor-not-allowed items-center gap-2 rounded-md bg-surface-muted px-3 text-label font-bold text-primary opacity-60'
          : 'inline-flex h-11 w-fit cursor-pointer items-center gap-2 rounded-md bg-surface-muted px-3 text-label font-bold text-primary hover:bg-surface-muted-hover'
      }
    >
      <Upload className="h-4 w-4" strokeWidth={1.75} />
      <span>{uploading ? 'Đang tải...' : label}</span>
      <input
        type="file"
        accept={accept}
        className="hidden"
        disabled={disabled || uploading}
        onChange={(e) => void handleChange(e)}
      />
    </label>
  )
}
