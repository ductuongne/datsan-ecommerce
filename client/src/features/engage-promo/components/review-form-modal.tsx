'use client'

import { useState } from 'react'
import Image from 'next/image'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Star, Upload, X } from 'lucide-react'
import { Button, Modal, Textarea } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { uploadMediaFile } from '@/lib/upload'
import { useToast } from '@/providers/toast-provider'
import { createReview } from '../services/review.service'

interface ReviewFormModalProps {
  open: boolean
  onClose: () => void
  onSuccess?: () => void
  venueId?: number
  productId?: number
  bookingId?: number
  orderItemId?: number
  title?: string
}

export function ReviewFormModal({
  open,
  onClose,
  onSuccess,
  venueId,
  productId,
  bookingId,
  orderItemId,
  title = 'Gửi đánh giá',
}: ReviewFormModalProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [rating, setRating] = useState(5)
  const [content, setContent] = useState('')
  const [mediaUrls, setMediaUrls] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submitMutation = useMutation({
    mutationFn: () =>
      createReview({
        venueId,
        productId,
        bookingId,
        orderItemId,
        rating,
        content: content.trim(),
        mediaUrls,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['reviews'] })
      void queryClient.invalidateQueries({ queryKey: ['venue', 'detail'] })
      void queryClient.invalidateQueries({ queryKey: ['marketplace', 'product'] })
      void queryClient.invalidateQueries({ queryKey: ['venues'] })
      void queryClient.invalidateQueries({ queryKey: ['booking', 'detail'] })
      void queryClient.invalidateQueries({ queryKey: ['order', 'detail'] })
      showToast('Cảm ơn bạn đã gửi đánh giá', 'success')
      setContent('')
      setMediaUrls([])
      onSuccess?.()
      onClose()
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể gửi đánh giá')
      setError(msg)
    },
  })

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (mediaUrls.length >= 4) {
      setError('Tối đa 4 ảnh đính kèm')
      return
    }
    setUploading(true)
    setError(null)
    try {
      const uploaded = await uploadMediaFile(file, 'reviews')
      setMediaUrls((prev) => [...prev, uploaded.url])
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Tải ảnh lên thất bại')
      setError(msg)
    } finally {
      setUploading(false)
      event.target.value = ''
    }
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (content.trim().length < 5) {
      setError('Nội dung đánh giá tối thiểu 5 ký tự')
      return
    }
    setError(null)
    submitMutation.mutate()
  }

  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="text-label font-bold text-primary">Đánh giá sao</span>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setRating(star)}
                aria-label={`${star} sao`}
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md bg-surface-subtle hover:bg-surface-muted"
              >
                <Star
                  className={star <= rating ? 'text-shop' : 'text-secondary'}
                  fill={star <= rating ? '#C2410C' : 'none'}
                  strokeWidth={1.75}
                />
              </button>
            ))}
          </div>
        </div>

        <Textarea
          label="Nội dung đánh giá"
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Chia sẻ trải nghiệm của bạn..."
          required
        />

        <div className="flex flex-col gap-2">
          <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-md bg-surface-muted px-3 py-2 text-label font-bold text-primary hover:bg-surface-muted-hover">
            <Upload className="h-4 w-4" strokeWidth={1.75} />
            <span>{uploading ? 'Đang tải ảnh...' : 'Thêm ảnh thực tế'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploading || mediaUrls.length >= 4}
              onChange={(e) => void handleUpload(e)}
            />
          </label>

          {mediaUrls.length > 0 ? (
            <div className="flex flex-wrap gap-3">
              {mediaUrls.map((url) => (
                <div
                  key={url}
                  className="flex flex-col gap-1.5 rounded-lg bg-surface-subtle p-2"
                >
                  <div className="relative h-20 w-20 overflow-hidden rounded-md bg-surface-muted">
                    <Image
                      src={url}
                      alt="Ảnh đánh giá"
                      fill
                      unoptimized={url.startsWith('http')}
                      sizes="80px"
                      className="object-cover"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label="Xóa ảnh"
                    onClick={() => setMediaUrls((prev) => prev.filter((u) => u !== url))}
                    leftIcon={<X className="h-4 w-4" strokeWidth={1.75} />}
                    className="w-full"
                  >
                    Xóa
                  </Button>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {error ? <p className="text-micro font-bold text-error">{error}</p> : null}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" variant="booking" disabled={submitMutation.isPending || uploading}>
            {submitMutation.isPending ? 'Đang gửi...' : 'Gửi đánh giá'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
