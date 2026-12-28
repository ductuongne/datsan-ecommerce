'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Clock, QrCode, Wallet } from 'lucide-react'
import { Button, Modal, Skeleton } from '@/components/ui'
import { createIdempotencyKey, getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import { useSlotHoldCountdown } from '@/features/booking-o2o/hooks/use-slot-hold-countdown'
import { getBookingById } from '@/features/booking-o2o/services/booking.service'
import { getOrderById } from '@/features/marketplace/services/order.service'
import { usePaymentPolling, type PaymentSuccessEventPayload } from '../hooks/use-payment-polling'
import { createVietQr, getMyWallet, payWithWallet } from '../services/payment.service'
import { SandboxVietQrButton } from './sandbox-vietqr-button'
import { VietQrBox } from './viet-qr-box'
import type { PaymentTargetRequest } from '@/types/match'

interface VietQrPaymentModalProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  target: PaymentTargetRequest
  amount: string
  expiresAt?: string | null
  onPaid: () => void
  onFallbackPoll?: () => Promise<boolean>
}

export function VietQrPaymentModal({
  open,
  onClose,
  title,
  subtitle,
  target,
  amount,
  expiresAt,
  onPaid,
  onFallbackPoll,
}: VietQrPaymentModalProps) {
  const isZeroAmount = BigInt(amount || '0') <= BigInt(0)
  const [selectedMethod, setSelectedMethod] = useState<'VIETQR' | 'INTERNAL_WALLET'>('VIETQR')
  const method = isZeroAmount ? 'INTERNAL_WALLET' : selectedMethod
  const { showToast } = useToast()
  const queryClient = useQueryClient()
  const idempotencyKeyRef = useRef<string | null>(null)
  const completedRef = useRef(false)
  const getSubmissionKey = () => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey()
    }
    return idempotencyKeyRef.current
  }

  useEffect(() => {
    idempotencyKeyRef.current = null
    if (open) {
      completedRef.current = false
    }
  }, [
    open,
    target.bookingId,
    target.orderId,
    target.splitShareId,
    target.coverRemainingMatchId,
  ])

  const countdown = useSlotHoldCountdown(open ? expiresAt : null, undefined, {
    bookingId: target.bookingId,
    splitShareId: target.splitShareId,
    listenSocket: Boolean(
      target.bookingId || target.splitShareId || target.coverRemainingMatchId,
    ),
  })
  const hasExpiry = Boolean(expiresAt)
  const isExpired = hasExpiry && countdown.isExpired

  const vietQrQuery = useQuery({
    queryKey: ['payment', 'vietqr', target, amount],
    queryFn: () => createVietQr(target),
    enabled: open && method === 'VIETQR' && !isExpired && !isZeroAmount,
    staleTime: 0,
  })

  const walletQuery = useQuery({
    queryKey: ['wallet', 'me'],
    queryFn: getMyWallet,
    enabled: open && method === 'INTERNAL_WALLET',
    staleTime: 0,
  })

  const handlePaymentComplete = () => {
    if (completedRef.current) return
    completedRef.current = true
    idempotencyKeyRef.current = null
    void queryClient.invalidateQueries({ queryKey: ['wallet'] })
    void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
    showToast('Thanh toán thành công', 'success')
    onPaid()
    onClose()
  }

  const [checkingStatus, setCheckingStatus] = useState(false)

  const defaultFallbackPoll = async (): Promise<boolean> => {
    if (onFallbackPoll) return onFallbackPoll()
    try {
      if (target.bookingId && target.orderId) {
        const [b, o] = await Promise.all([
          getBookingById(target.bookingId),
          getOrderById(target.orderId),
        ])
        return b.paymentStatus === 'PAID' && o.paymentStatus === 'PAID'
      }
      if (target.bookingId) {
        const b = await getBookingById(target.bookingId)
        return b.paymentStatus === 'PAID'
      }
      if (target.orderId) {
        const o = await getOrderById(target.orderId)
        return o.paymentStatus === 'PAID'
      }
    } catch {
      return false
    }
    return false
  }

  const handleManualCheck = async () => {
    setCheckingStatus(true)
    try {
      const paid = await defaultFallbackPoll()
      if (paid) {
        handlePaymentComplete()
      } else {
        showToast('Hệ thống chưa nhận được xác nhận chuyển khoản, vui lòng thử lại sau ít giây', 'neutral')
      }
    } finally {
      setCheckingStatus(false)
    }
  }

  usePaymentPolling({
    enabled: open && method === 'VIETQR' && !isExpired && !isZeroAmount,
    onPaid: (payload?: PaymentSuccessEventPayload) => {
      if (payload) {
        if (target.bookingId && payload.bookingId !== target.bookingId) return
        if (target.orderId && payload.orderId !== target.orderId) return
        if (target.splitShareId && payload.splitShareId !== target.splitShareId) return
        if (
          target.coverRemainingMatchId &&
          payload.kind &&
          payload.kind !== 'COVER_REMAINING'
        ) {
          return
        }
      }
      handlePaymentComplete()
    },
    onFallbackPoll: defaultFallbackPoll,
  })

  const walletPayMutation = useMutation({
    mutationFn: () => payWithWallet(target, getSubmissionKey()),
    onSuccess: () => {
      handlePaymentComplete()
    },
    onError: (err) => {
      const msg =
        getApiErrorMessage(err, 'Không thể thanh toán bằng ví lúc này')
      showToast(msg, 'error')
    },
  })

  const walletBalanceBigInt = BigInt(walletQuery.data?.walletBalance || '0')
  const targetAmountBigInt = BigInt(
    vietQrQuery.data?.amount || amount || '0',
  )
  const isInsufficientBalance = walletBalanceBigInt < targetAmountBigInt

  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="flex flex-col gap-4">
        {subtitle ? <p className="text-micro text-secondary">{subtitle}</p> : null}

        {hasExpiry ? (
          <div
            className={cn(
              'flex items-center justify-between rounded-md px-3 py-2 text-micro font-bold',
              isExpired ? 'bg-error-soft text-error' : 'bg-booking-soft text-booking',
            )}
          >
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4" strokeWidth={1.75} />
              <span>{isExpired ? 'Đã hết hạn giữ chỗ' : 'Thời gian giữ chỗ còn lại'}</span>
            </span>
            <span className="font-mono text-body-bold tabular-nums">{countdown.formatted}</span>
          </div>
        ) : null}

        {!isZeroAmount ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSelectedMethod('VIETQR')}
              className={cn(
                'inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-md px-3 text-label font-bold',
                method === 'VIETQR'
                  ? 'bg-booking text-on-brand'
                  : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
              )}
            >
              <QrCode className="h-4 w-4" strokeWidth={1.75} />
              <span>VietQR</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedMethod('INTERNAL_WALLET')}
              className={cn(
                'inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-md px-3 text-label font-bold',
                method === 'INTERNAL_WALLET'
                  ? 'bg-booking text-on-brand'
                  : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
              )}
            >
              <Wallet className="h-4 w-4" strokeWidth={1.75} />
              <span>Ví nội bộ</span>
            </button>
          </div>
        ) : null}

        {isExpired ? (
          <div className="rounded-lg bg-surface-subtle p-4 text-center text-micro text-secondary">
            Phiên giữ chỗ đã hết hạn. Vui lòng đóng hộp thoại và chọn lại ca sân mới.
          </div>
        ) : method === 'VIETQR' ? (
          vietQrQuery.isLoading ? (
            <Skeleton className="h-80 w-full" rounded="lg" />
          ) : vietQrQuery.isError ? (
            <div className="flex flex-col items-center gap-3 rounded-lg bg-surface-subtle p-5 text-center">
              <p className="text-micro font-bold text-error">
                {getApiErrorMessage(vietQrQuery.error, 'Không thể tạo mã VietQR')}
              </p>
              <Button variant="booking" onClick={() => void vietQrQuery.refetch()}>
                Thử tạo lại mã
              </Button>
            </div>
          ) : vietQrQuery.data ? (
            <div className="flex flex-col gap-3">
              <VietQrBox
                amount={vietQrQuery.data.amount}
                transferContent={vietQrQuery.data.transferContent}
                qrCodeUrl={vietQrQuery.data.qrCodeUrl}
              />
              <SandboxVietQrButton
                transferContent={vietQrQuery.data.transferContent}
                amount={vietQrQuery.data.amount}
                disabled={isExpired}
                onConfirmed={handlePaymentComplete}
              />
              {target.bookingId || target.orderId || onFallbackPoll ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={checkingStatus}
                  onClick={() => void handleManualCheck()}
                  className="w-full"
                >
                  {checkingStatus
                    ? 'Đang kiểm tra...'
                    : 'Kiểm tra trạng thái thanh toán'}
                </Button>
              ) : null}
            </div>
          ) : null
        ) : walletQuery.isLoading ? (
          <Skeleton className="h-40 w-full" rounded="lg" />
        ) : (
          <div className="flex flex-col gap-4 rounded-lg bg-surface-subtle p-4">
            <div className="flex items-center justify-between text-micro">
              <span className="text-secondary">Số dư ví hiện tại</span>
              <span className="font-mono text-body-bold font-bold tabular-nums text-primary">
                {formatVnd(walletQuery.data?.walletBalance || '0')}
              </span>
            </div>

            <div className="flex items-center justify-between text-micro">
              <span className="text-secondary">Số tiền thanh toán</span>
              <span className="font-mono text-body-bold font-bold tabular-nums text-booking">
                {formatVnd(targetAmountBigInt)}
              </span>
            </div>

            {isInsufficientBalance ? (
              <div className="flex flex-col gap-2 rounded-md bg-error-soft p-3 text-micro text-error">
                <p className="font-bold">Số dư ví không đủ để thanh toán giao dịch này.</p>
                <Link
                  href="/tai-khoan"
                  onClick={onClose}
                  className="font-bold underline"
                >
                  Đi tới trang Ví để nạp thêm tiền
                </Link>
              </div>
            ) : null}

            <Button
              variant="booking"
              size="cta"
              disabled={walletPayMutation.isPending || isInsufficientBalance || isExpired}
              onClick={() => walletPayMutation.mutate()}
              className="w-full"
            >
              {walletPayMutation.isPending
                ? 'Đang xử lý...'
                : isZeroAmount
                  ? 'Xác nhận thanh toán 0 đ'
                  : 'Thanh toán bằng Ví'}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  )
}
