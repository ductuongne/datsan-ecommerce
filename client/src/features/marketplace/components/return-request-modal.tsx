'use client'

import { useRef, useState, type FormEvent } from 'react'
import Image from 'next/image'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import {
  Button,
  Input,
  MediaUploadButton,
  Modal,
  Select,
  Textarea,
} from '@/components/ui'
import { ApiClientError, createIdempotencyKey, getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import {
  createReturnFormSchema,
  RETURN_MEDIA_ACCEPT,
  RETURN_REASON_PRESETS,
} from '../schemas/shop.schema'
import { createReturnRequest } from '../services/return.service'
import type { OrderItemDto, ReturnMediaType } from '@/types/shop'

interface ReturnRequestModalProps {
  open: boolean
  onClose: () => void
  orderCode: string
  orderItem: OrderItemDto | null
  remainingQty: number
  onSuccess?: () => void
}

interface DraftMediaItem {
  mediaUrl: string
  mediaType: ReturnMediaType
}

const OTHER_REASON_VALUE = 'Khác'

export function ReturnRequestModal({
  open,
  onClose,
  orderCode,
  orderItem,
  remainingQty,
  onSuccess,
}: ReturnRequestModalProps) {
  if (!open || !orderItem) return null
  return (
    <ReturnRequestModalInner
      key={orderItem.id}
      onClose={onClose}
      orderCode={orderCode}
      orderItem={orderItem}
      remainingQty={remainingQty}
      onSuccess={onSuccess}
    />
  )
}

function ReturnRequestModalInner({
  onClose,
  orderCode,
  orderItem,
  remainingQty,
  onSuccess,
}: Omit<ReturnRequestModalProps, 'open' | 'orderItem'> & {
  orderItem: OrderItemDto
}) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const idempotencyKeyRef = useRef<string | null>(null)

  const [quantityInput, setQuantityInput] = useState('1')
  const [reasonPreset, setReasonPreset] = useState<string>(RETURN_REASON_PRESETS[0])
  const [customReason, setCustomReason] = useState('')
  const [description, setDescription] = useState('')
  const [media, setMedia] = useState<DraftMediaItem[]>([])
  const [isUploading, setIsUploading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const resetIdempotency = () => {
    idempotencyKeyRef.current = null
  }

  const getSubmissionKey = () => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey()
    }
    return idempotencyKeyRef.current
  }

  const createMutation = useMutation({
    mutationFn: (payload: {
      orderItemId: number
      quantity: number
      reason: string
      description: string
      media: DraftMediaItem[]
    }) => createReturnRequest(payload, getSubmissionKey()),
    onSuccess: (created) => {
      idempotencyKeyRef.current = null
      void queryClient.invalidateQueries({ queryKey: ['order', 'detail', orderCode] })
      void queryClient.invalidateQueries({ queryKey: ['orders'] })
      void queryClient.invalidateQueries({ queryKey: ['returns'] })
      showToast(
        `Đã gửi yêu cầu trả hàng #${created.id}. Tiền hoàn dự kiến: ${formatVnd(created.refundAmount)}`,
        'success',
      )
      onSuccess?.()
      onClose()
    },
    onError: (err) => {
      if (
        err instanceof ApiClientError &&
        err.statusCode >= 400 &&
        err.statusCode < 500 &&
        err.statusCode !== 409
      ) {
        idempotencyKeyRef.current = null
      }
      setFormError(getApiErrorMessage(err, 'Không thể gửi yêu cầu trả hàng'))
    },
  })

  const isBusy = createMutation.isPending || isUploading

  const handleClose = () => {
    if (isBusy) return
    resetIdempotency()
    onClose()
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (isBusy) return
    setFormError(null)

    const resolvedReason =
      reasonPreset === OTHER_REASON_VALUE ? customReason.trim() : reasonPreset
    const parsed = createReturnFormSchema.safeParse({
      quantity: quantityInput.trim(),
      reason: resolvedReason,
      description,
      media,
    })

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Dữ liệu yêu cầu trả hàng chưa hợp lệ')
      return
    }
    if (parsed.data.quantity > remainingQty) {
      setFormError(`Số lượng tối đa có thể trả là ${remainingQty}`)
      return
    }

    createMutation.mutate({
      orderItemId: orderItem.id,
      quantity: parsed.data.quantity,
      reason: parsed.data.reason,
      description: parsed.data.description,
      media: parsed.data.media,
    })
  }

  return (
    <Modal
      open
      onClose={handleClose}
      title={`Yêu cầu trả hàng (${orderCode})`}
      description="Gửi minh chứng để cửa hàng xem xét duyệt hoàn tiền về ví DatSanVN."
      maxWidthClassName="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div className="rounded-lg bg-surface-subtle p-4 text-micro">
          <p className="text-body-bold font-bold text-primary">{orderItem.productName}</p>
          <p className="mt-1 font-mono tabular-nums text-secondary">
            Đơn giá: {formatVnd(orderItem.unitPrice)} | Đã mua: {orderItem.quantity} | Có thể
            trả: <strong className="text-shop">{remainingQty}</strong>
          </p>
        </div>

        <Input
          label="Số lượng muốn trả"
          type="number"
          inputMode="numeric"
          min={1}
          max={Math.max(1, remainingQty)}
          value={quantityInput}
          disabled={createMutation.isPending}
          onChange={(e) => {
            resetIdempotency()
            setQuantityInput(e.target.value)
            if (formError) setFormError(null)
          }}
          className="font-mono tabular-nums"
          microText={`Chọn từ 1 đến ${remainingQty} sản phẩm.`}
          required
        />

        <Select
          label="Lý do trả hàng"
          value={reasonPreset}
          disabled={createMutation.isPending}
          onChange={(e) => {
            resetIdempotency()
            setReasonPreset(e.target.value)
          }}
          options={RETURN_REASON_PRESETS.map((r) => ({ value: r, label: r }))}
        />

        {reasonPreset === OTHER_REASON_VALUE ? (
          <Input
            label="Nhập lý do cụ thể"
            value={customReason}
            maxLength={255}
            disabled={createMutation.isPending}
            onChange={(e) => {
              resetIdempotency()
              setCustomReason(e.target.value)
            }}
            placeholder="Ví dụ: Sản phẩm bị rách bao bì, thiếu tem bảo hành..."
            microText="Từ 3 đến 255 ký tự."
            required
          />
        ) : null}

        <Textarea
          label="Mô tả chi tiết tình trạng sản phẩm"
          rows={3}
          maxLength={2000}
          value={description}
          disabled={createMutation.isPending}
          onChange={(e) => {
            resetIdempotency()
            setDescription(e.target.value)
          }}
          placeholder="Mô tả rõ lỗi, vị trí hư hỏng hoặc sự khác biệt so với đơn đặt..."
          microText="Tối thiểu 10 ký tự để cửa hàng xác minh nhanh chóng."
          required
        />

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-label font-bold text-primary">
              Ảnh / Video minh chứng ({media.length}/6)
            </span>
            <MediaUploadButton
              folder="returns"
              label="Tải ảnh hoặc video"
              accept={RETURN_MEDIA_ACCEPT}
              disabled={createMutation.isPending || media.length >= 6}
              errorMessage="Tải ảnh/video minh chứng thất bại"
              onUploadingChange={setIsUploading}
              onUploadedFile={(uploaded) => {
                resetIdempotency()
                setMedia((prev) => {
                  if (prev.length >= 6) return prev
                  if (prev.some((m) => m.mediaUrl === uploaded.url)) return prev
                  return [
                    ...prev,
                    {
                      mediaUrl: uploaded.url,
                      mediaType: uploaded.type === 'video' ? 'VIDEO' : 'IMAGE',
                    },
                  ]
                })
              }}
            />
          </div>
          <p className="text-micro text-secondary">
            Bắt buộc 1 đến 6 tệp (JPG, PNG, WEBP, GIF, MP4, MOV, WEBM; tối đa 10MB/tệp). Tải
            từng tệp để đảm bảo ổn định.
          </p>

          {media.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {media.map((item, idx) => (
                <div
                  key={item.mediaUrl}
                  className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-2"
                >
                  {item.mediaType === 'VIDEO' ? (
                    <video
                      src={item.mediaUrl}
                      controls
                      preload="metadata"
                      className="h-36 w-full rounded-md bg-primary object-contain"
                    />
                  ) : (
                    <div className="relative h-36 w-full overflow-hidden rounded-md bg-surface-muted">
                      <Image
                        src={item.mediaUrl}
                        alt={`Minh chứng ${idx + 1}`}
                        fill
                        unoptimized={item.mediaUrl.startsWith('http')}
                        sizes="200px"
                        className="object-cover"
                      />
                    </div>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={isBusy}
                    aria-label={`Xóa minh chứng ${idx + 1}`}
                    onClick={() => {
                      resetIdempotency()
                      setMedia((prev) => prev.filter((m) => m.mediaUrl !== item.mediaUrl))
                    }}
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

        <div className="rounded-lg bg-shop-soft p-3 text-micro text-shop">
          <strong>Chính sách hoàn tiền:</strong> Khi cửa hàng chấp nhận, hệ thống hoàn tiền gốc
          của sản phẩm sau khi trừ phần voucher phân bổ trực tiếp vào Ví DatSanVN. Không hoàn
          lại mã voucher và phí vận chuyển.
        </div>

        {formError ? <p className="text-micro font-bold text-error">{formError}</p> : null}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" disabled={isBusy} onClick={handleClose}>
            Đóng
          </Button>
          <Button
            type="submit"
            variant="shop"
            size="cta"
            disabled={isUploading}
            isLoading={createMutation.isPending}
            loadingText="Đang gửi yêu cầu..."
          >
            {isUploading ? 'Đang tải tệp...' : 'Gửi yêu cầu trả hàng'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
