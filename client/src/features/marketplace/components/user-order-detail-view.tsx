'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CheckCircle2, RotateCcw, Star } from 'lucide-react'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Skeleton,
  StatusBadge,
} from '@/components/ui'
import { ApiClientError, createIdempotencyKey, getApiErrorMessage } from '@/lib/api'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import { PAYMENT_STATUS_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { ReviewFormModal } from '@/features/engage-promo/components/review-form-modal'
import { SignedDocumentCard } from '@/features/match-payment/components/signed-document-card'
import { VietQrPaymentModal } from '@/features/match-payment/components/viet-qr-payment-modal'
import { useToast } from '@/providers/toast-provider'
import { FULFILLMENT_LABELS, RETURN_WINDOW_DAYS } from '../schemas/shop.schema'
import {
  cancelOrder,
  confirmOrderReceived,
  downloadOrderInvoicePdf,
  getOrderById,
  listOrders,
} from '../services/order.service'
import { cancelReturnRequest } from '../services/return.service'
import { ReturnRequestModal } from './return-request-modal'
import type { OrderItemDto } from '@/types/shop'

const RETURN_WINDOW_MS = RETURN_WINDOW_DAYS * 86_400_000

async function resolveOrderByCodeOrId(codeOrId: string) {
  if (/^\d+$/.test(codeOrId)) {
    return getOrderById(Number(codeOrId))
  }
  const listRes = await listOrders({ page: 1, limit: 20, search: codeOrId })
  const matched = listRes.data.find(
    (o) => o.orderCode.toUpperCase() === codeOrId.toUpperCase(),
  )
  if (!matched) {
    throw new Error('Không tìm thấy đơn hàng với mã này')
  }
  return getOrderById(matched.id)
}

export function UserOrderDetailView({ code }: { code: string }) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [nowMs] = useState(() => Date.now())
  const confirmIdempotencyRef = useRef<string | null>(null)
  const [payOpen, setPayOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [confirmReceivedOpen, setConfirmReceivedOpen] = useState(false)
  const [cancelReturnTargetId, setCancelReturnTargetId] = useState<number | null>(null)
  const [returnTarget, setReturnTarget] = useState<{
    item: OrderItemDto
    remainingQty: number
  } | null>(null)
  const [reviewTarget, setReviewTarget] = useState<{
    productId: number
    orderItemId: number
    productName: string
  } | null>(null)

  const orderQuery = useQuery({
    queryKey: ['order', 'detail', code],
    queryFn: () => resolveOrderByCodeOrId(code),
  })

  const order = orderQuery.data

  const invalidateOrderAndReturns = (includeWalletAndAnalytics = false) => {
    void queryClient.invalidateQueries({ queryKey: ['order', 'detail', code] })
    void queryClient.invalidateQueries({ queryKey: ['orders'] })
    void queryClient.invalidateQueries({ queryKey: ['order'] })
    void queryClient.invalidateQueries({ queryKey: ['returns'] })
    void queryClient.invalidateQueries({ queryKey: ['partner', 'orders'] })
    void queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] })
    if (includeWalletAndAnalytics) {
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
      void queryClient.invalidateQueries({ queryKey: ['wallet'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'wallet'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'payouts'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'analytics'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'payments'] })
    }
  }

  const isStaleStateError = (err: unknown) =>
    err instanceof ApiClientError &&
    (err.statusCode === 400 || err.statusCode === 404 || err.statusCode === 409)

  const cancelMutation = useMutation({
    mutationFn: () => cancelOrder(order!.id, { cancelReason: 'Khách hàng hủy đơn' }),
    onSuccess: () => {
      setCancelOpen(false)
      showToast('Đã hủy đơn hàng', 'success')
      void queryClient.invalidateQueries({ queryKey: ['order', 'detail', code] })
      void queryClient.invalidateQueries({ queryKey: ['orders', 'mine'] })
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể hủy đơn hàng')
      showToast(msg, 'error')
    },
  })

  const confirmReceivedMutation = useMutation({
    mutationFn: () => {
      if (!confirmIdempotencyRef.current) {
        confirmIdempotencyRef.current = createIdempotencyKey()
      }
      return confirmOrderReceived(order!.id, confirmIdempotencyRef.current)
    },
    onSuccess: () => {
      confirmIdempotencyRef.current = null
      setConfirmReceivedOpen(false)
      invalidateOrderAndReturns(true)
      showToast('Đã xác nhận nhận hàng thành công', 'success')
    },
    onError: (err) => {
      if (isStaleStateError(err)) {
        confirmIdempotencyRef.current = null
        invalidateOrderAndReturns(false)
      }
      showToast(getApiErrorMessage(err, 'Không thể xác nhận nhận hàng'), 'error')
    },
  })

  const cancelReturnMutation = useMutation({
    mutationFn: (returnId: number) => cancelReturnRequest(returnId),
    onSuccess: (updated) => {
      setCancelReturnTargetId(null)
      invalidateOrderAndReturns(false)
      showToast(`Đã hủy yêu cầu trả hàng #${updated.id}`, 'success')
    },
    onError: (err) => {
      if (isStaleStateError(err)) {
        invalidateOrderAndReturns(false)
      }
      showToast(getApiErrorMessage(err, 'Không thể hủy yêu cầu trả hàng'), 'error')
    },
  })

  if (orderQuery.isLoading) {
    return <Skeleton className="h-96 w-full" rounded="lg" />
  }

  if (orderQuery.isError || !order) {
    return (
      <EmptyState
        title="Không thể tải chi tiết đơn hàng"
        description={
          orderQuery.error instanceof ApiClientError
            ? orderQuery.error.message
            : orderQuery.error instanceof Error
              ? orderQuery.error.message
              : 'Vui lòng thử lại sau.'
        }
        action={
          <Link href="/tai-khoan/orders">
            <Button variant="shop">Quay lại đơn hàng</Button>
          </Link>
        }
      />
    )
  }

  const hasUnpaidAttachedBooking = order.booking?.status === 'PENDING_HOLD'
  const canPay =
    order.paymentStatus === 'PENDING' &&
    order.status !== 'CANCELLED' &&
    !hasUnpaidAttachedBooking
  const canCancel = order.status === 'PENDING' && order.paymentStatus !== 'PAID'
  const canDownloadInvoicePdf =
    order.status !== 'CANCELLED' && order.paymentStatus === 'PAID'

  const deliveredAtMs = order.deliveredAt ? new Date(order.deliveredAt).getTime() : NaN
  const hasValidDeliveredAt = Number.isFinite(deliveredAtMs)
  const returnDeadlineMs = hasValidDeliveredAt ? deliveredAtMs + RETURN_WINDOW_MS : NaN
  const withinReturnWindow = hasValidDeliveredAt && nowMs <= returnDeadlineMs
  const hasPendingReturn = (order.items ?? []).some((it) =>
    (it.returnRequests ?? []).some((r) => r.status === 'PENDING'),
  )
  const showDeliveredBanner =
    order.status === 'DELIVERED' && order.paymentStatus === 'PAID'

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/tai-khoan/orders"
          className="inline-flex items-center gap-1.5 text-label font-bold text-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          <span>Quay lại danh sách đơn hàng</span>
        </Link>
      </div>

      <section className="flex flex-col gap-5 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-h2 font-bold tabular-nums text-primary">
              {order.orderCode}
            </p>
            <p className="mt-1 text-micro text-secondary">
              {order.shop?.name ?? `Shop #${order.shopId}`} |{' '}
              {FULFILLMENT_LABELS[order.fulfillmentType]} |{' '}
              <span className="font-mono tabular-nums">{formatDateTimeVi(order.createdAt)}</span>
            </p>
            {order.deliveredAt ? (
              <p className="mt-1 text-micro text-secondary">
                Đã giao lúc:{' '}
                <span className="font-mono tabular-nums">{formatDateTimeVi(order.deliveredAt)}</span>
              </p>
            ) : null}
            {order.completedAt ? (
              <p className="mt-0.5 text-micro text-booking">
                Hoàn tất lúc:{' '}
                <span className="font-mono tabular-nums">{formatDateTimeVi(order.completedAt)}</span>
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            <StatusBadge domain="order" status={order.status} />
            <Badge variant={order.paymentStatus === 'PAID' ? 'success' : 'neutral'}>
              {PAYMENT_STATUS_LABELS[order.paymentStatus]}
            </Badge>
          </div>
        </div>

        {showDeliveredBanner ? (
          <div className="flex flex-col justify-between gap-3 rounded-lg bg-booking-soft p-4 sm:flex-row sm:items-center">
            <div className="text-micro text-booking">
              <p className="font-bold">
                {withinReturnWindow
                  ? `Bạn có thể yêu cầu trả hàng đến ${formatDateTimeVi(new Date(returnDeadlineMs))}`
                  : `Đã hết thời hạn trả hàng ${RETURN_WINDOW_DAYS} ngày`}
              </p>
              <p className="mt-0.5">
                {hasPendingReturn
                  ? 'Đơn hàng đang có yêu cầu trả hàng chờ duyệt. Vui lòng đợi cửa hàng xử lý hoặc hủy yêu cầu trước khi xác nhận hoàn tất.'
                  : 'Nếu bạn đã kiểm tra và hài lòng với sản phẩm, hãy xác nhận để hoàn tất đơn hàng.'}
              </p>
            </div>
            <Button
              variant="booking"
              className="shrink-0"
              disabled={hasPendingReturn || confirmReceivedMutation.isPending}
              onClick={() => {
                confirmIdempotencyRef.current = null
                setConfirmReceivedOpen(true)
              }}
              leftIcon={<CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />}
            >
              Đã nhận hàng & Hài lòng
            </Button>
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          {order.deliveryInfo ? (
            <div className="rounded-lg bg-surface-subtle p-4 text-micro">
              <p className="font-bold text-primary">Thông tin giao hàng</p>
              <p className="mt-1 text-primary">
                {order.deliveryInfo.receiverName} | {order.deliveryInfo.phoneNumber}
              </p>
              <p className="text-secondary">
                {order.deliveryInfo.fullAddress}, {order.deliveryInfo.district},{' '}
                {order.deliveryInfo.province}
              </p>
            </div>
          ) : order.pickupInfo ? (
            <div className="rounded-lg bg-surface-subtle p-4 text-micro">
              <p className="font-bold text-primary">Thông tin nhận tại sân</p>
              <p className="mt-1 text-primary">
                {order.pickupInfo.receiverName} | {order.pickupInfo.phoneNumber}
              </p>
              {order.pickupInfo.pickupNote ? (
                <p className="text-secondary">Ghi chú: {order.pickupInfo.pickupNote}</p>
              ) : null}
            </div>
          ) : null}

          {order.status === 'CANCELLED' && order.cancelReason ? (
            <div className="rounded-lg bg-error-soft p-3 text-micro text-error">
              Lý do hủy: {order.cancelReason}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-3">
          {(order.items ?? []).map((item) => {
            const itemReturns = item.returnRequests ?? []
            const activeReturnQty = itemReturns
              .filter((r) => r.status === 'PENDING' || r.status === 'REFUNDED')
              .reduce((sum, r) => sum + r.quantity, 0)
            const remainingReturnQty = Math.max(0, item.quantity - activeReturnQty)
            const canRequestReturn =
              item.itemType === 'SALE' &&
              order.paymentStatus === 'PAID' &&
              order.status === 'DELIVERED' &&
              withinReturnWindow &&
              remainingReturnQty > 0
            const canShowReview =
              (order.status === 'DELIVERED' || order.status === 'COMPLETED') &&
              !item.review &&
              activeReturnQty < item.quantity

            return (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-md bg-surface-subtle p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-body-bold font-bold text-primary">{item.productName}</p>
                    <p className="font-mono text-micro tabular-nums text-secondary">
                      {formatVnd(item.unitPrice)} x {item.quantity}
                      {item.itemType === 'RENTAL' ? ` (${item.rentalSlots} ca thuê)` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canRequestReturn ? (
                      <Button
                        variant="shop"
                        onClick={() =>
                          setReturnTarget({ item, remainingQty: remainingReturnQty })
                        }
                        leftIcon={<RotateCcw className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Yêu cầu trả hàng
                      </Button>
                    ) : null}

                    {order.status === 'DELIVERED' || order.status === 'COMPLETED' ? (
                      item.review ? (
                        <Badge variant="success">Đã đánh giá ({item.review.rating}/5)</Badge>
                      ) : activeReturnQty >= item.quantity ? (
                        <Badge variant="neutral">Đã/đang trả toàn bộ</Badge>
                      ) : canShowReview ? (
                        <Button
                          variant="secondary"
                          onClick={() =>
                            setReviewTarget({
                              productId: item.productId,
                              orderItemId: item.id,
                              productName: item.productName,
                            })
                          }
                          leftIcon={<Star className="h-4 w-4" strokeWidth={1.75} />}
                        >
                          Đánh giá
                        </Button>
                      ) : null
                    ) : null}
                  </div>
                </div>

                {itemReturns.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {itemReturns.map((rr) => (
                      <div
                        key={rr.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface p-3 text-micro"
                      >
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold tabular-nums text-primary">
                              YC #{rr.id}
                            </span>
                            <StatusBadge domain="return" status={rr.status} />
                            <span className="font-mono tabular-nums text-secondary">
                              SL trả: {rr.quantity}
                            </span>
                            {rr.status === 'PENDING' || rr.status === 'REFUNDED' ? (
                              <span className="font-mono font-bold tabular-nums text-booking">
                                {rr.status === 'REFUNDED'
                                  ? `Đã hoàn vào ví: ${formatVnd(rr.refundAmount)}`
                                  : `Dự kiến hoàn: ${formatVnd(rr.refundAmount)}`}
                              </span>
                            ) : null}
                          </div>
                          <p className="text-secondary">Lý do: {rr.reason}</p>
                          {rr.status === 'REJECTED' && rr.rejectReason ? (
                            <p className="font-bold text-error">Lý do từ chối: {rr.rejectReason}</p>
                          ) : null}
                        </div>
                        {rr.status === 'PENDING' ? (
                          <Button
                            variant="danger"
                            disabled={cancelReturnMutation.isPending}
                            onClick={() => setCancelReturnTargetId(rr.id)}
                          >
                            Hủy yêu cầu
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>

        <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4 text-micro">
          <div className="flex justify-between">
            <span className="text-secondary">Tạm tính</span>
            <span className="font-mono font-bold tabular-nums text-primary">
              {formatVnd(order.itemsSubTotal)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-secondary">Phí vận chuyển</span>
            <span className="font-mono font-bold tabular-nums text-primary">
              {formatVnd(order.shippingFee)}
            </span>
          </div>
          {BigInt(order.voucherDiscount || '0') > BigInt(0) ? (
            <div className="flex justify-between text-shop">
              <span>Giảm giá ({order.voucherCode})</span>
              <span className="font-mono font-bold tabular-nums">
                -{formatVnd(order.voucherDiscount)}
              </span>
            </div>
          ) : null}
          <div className="flex justify-between pt-2">
            <span className="text-body-bold font-bold text-primary">Tổng thanh toán</span>
            <span className="font-mono text-h2 font-bold tabular-nums text-shop">
              {formatVnd(order.finalTotal)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          {hasUnpaidAttachedBooking &&
          order.paymentStatus === 'PENDING' &&
          order.status !== 'CANCELLED' &&
          order.booking ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-lg bg-booking-soft p-4 text-micro text-booking">
              <span className="font-bold">
                Đơn dịch vụ này gắn với lịch đặt sân {order.booking.bookingCode} đang giữ chỗ. Vui lòng thanh toán lịch sân trước hoặc thanh toán gộp.
              </span>
              <Link href={`/tai-khoan/bookings/${order.booking.bookingCode}`}>
                <Button variant="booking">Đi tới lịch đặt sân</Button>
              </Link>
            </div>
          ) : null}
          {canPay ? (
            <Button variant="shop" size="cta" onClick={() => setPayOpen(true)}>
              Thanh toán ngay
            </Button>
          ) : null}
          {canCancel ? (
            <Button
              variant="danger"
              disabled={cancelMutation.isPending}
              onClick={() => setCancelOpen(true)}
            >
              Hủy đơn hàng
            </Button>
          ) : null}
        </div>
      </section>

      {canDownloadInvoicePdf ? (
        <SignedDocumentCard
          docType="ORDER_INVOICE"
          code={order.orderCode}
          amount={order.finalTotal}
          paymentStatus={order.paymentStatus}
          accent="shop"
          title="Xuất hóa đơn"
          description="Tải hóa đơn mua sắm hoặc thuê dụng cụ định dạng A4."
          buttonLabel="Tải hóa đơn"
          onDownload={() =>
            downloadOrderInvoicePdf(order.id, order.orderCode)
          }
        />
      ) : null}

      <VietQrPaymentModal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={`Thanh toán ${order.orderCode}`}
        target={{ orderId: order.id }}
        amount={order.finalTotal}
        onPaid={() => invalidateOrderAndReturns(true)}
      />

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => {
          if (!cancelMutation.isPending) setCancelOpen(false)
        }}
        onConfirm={() => cancelMutation.mutate()}
        title="Xác nhận hủy đơn hàng"
        message="Bạn có chắc chắn muốn hủy đơn hàng này?"
        confirmText="Hủy đơn"
        confirmVariant="danger"
        isSubmitting={cancelMutation.isPending}
      />

      <ConfirmDialog
        open={confirmReceivedOpen}
        onClose={() => {
          if (!confirmReceivedMutation.isPending) {
            confirmIdempotencyRef.current = null
            setConfirmReceivedOpen(false)
          }
        }}
        onConfirm={() => confirmReceivedMutation.mutate()}
        title="Xác nhận đã nhận hàng & hài lòng"
        message={`Sau khi xác nhận hoàn tất đơn ${order.orderCode}, bạn sẽ không thể gửi yêu cầu trả hàng mới và tiền hàng sẽ được chuyển cho cửa hàng.`}
        confirmText="Xác nhận hoàn tất"
        confirmVariant="booking"
        isSubmitting={confirmReceivedMutation.isPending}
      />

      <ConfirmDialog
        open={cancelReturnTargetId !== null}
        onClose={() => {
          if (!cancelReturnMutation.isPending) setCancelReturnTargetId(null)
        }}
        onConfirm={() => {
          if (cancelReturnTargetId !== null) {
            cancelReturnMutation.mutate(cancelReturnTargetId)
          }
        }}
        title="Hủy yêu cầu trả hàng"
        message={`Bạn có chắc muốn hủy yêu cầu trả hàng #${cancelReturnTargetId ?? ''}? Bạn vẫn có thể gửi lại yêu cầu mới nếu còn trong thời hạn ${RETURN_WINDOW_DAYS} ngày.`}
        confirmText="Xác nhận hủy"
        confirmVariant="danger"
        isSubmitting={cancelReturnMutation.isPending}
      />

      <ReturnRequestModal
        open={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        orderCode={order.orderCode}
        orderItem={returnTarget?.item ?? null}
        remainingQty={returnTarget?.remainingQty ?? 0}
      />

      {reviewTarget ? (
        <ReviewFormModal
          open={Boolean(reviewTarget)}
          onClose={() => setReviewTarget(null)}
          productId={reviewTarget.productId}
          orderItemId={reviewTarget.orderItemId}
          title={`Đánh giá: ${reviewTarget.productName}`}
        />
      ) : null}
    </div>
  )
}
