'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Star } from 'lucide-react'
import { Badge, Button, ConfirmDialog, EmptyState, Skeleton } from '@/components/ui'
import { ApiClientError, getApiErrorMessage } from '@/lib/api'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import { PAYMENT_STATUS_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { ReviewFormModal } from '@/features/engage-promo/components/review-form-modal'
import { SignedDocumentCard } from '@/features/match-payment/components/signed-document-card'
import { VietQrPaymentModal } from '@/features/match-payment/components/viet-qr-payment-modal'
import { useToast } from '@/providers/toast-provider'
import { FULFILLMENT_LABELS, ORDER_STATUS_LABELS } from '../schemas/shop.schema'
import {
  cancelOrder,
  downloadOrderInvoicePdf,
  getOrderById,
  listOrders,
} from '../services/order.service'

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
  const [payOpen, setPayOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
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
          </div>

          <div className="flex flex-wrap gap-2">
            <Badge variant={order.status === 'CANCELLED' ? 'error' : 'shop'}>
              {ORDER_STATUS_LABELS[order.status]}
            </Badge>
            <Badge variant={order.paymentStatus === 'PAID' ? 'success' : 'neutral'}>
              {PAYMENT_STATUS_LABELS[order.paymentStatus]}
            </Badge>
          </div>
        </div>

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

        <div className="flex flex-col gap-2">
          {(order.items ?? []).map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface-subtle p-3"
            >
              <div>
                <p className="text-body-bold font-bold text-primary">{item.productName}</p>
                <p className="font-mono text-micro tabular-nums text-secondary">
                  {formatVnd(item.unitPrice)} x {item.quantity}
                  {item.itemType === 'RENTAL' ? ` (${item.rentalSlots} ca thuê)` : ''}
                </p>
              </div>

              {order.status === 'COMPLETED' ? (
                item.review ? (
                  <Badge variant="success">Đã đánh giá ({item.review.rating}/5)</Badge>
                ) : (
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
                )
              ) : null}
            </div>
          ))}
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
          title="Hóa đơn điện tử PDF"
          description="Tải hóa đơn mua sắm hoặc thuê dụng cụ có gắn mã QR và chữ ký xác thực."
          buttonLabel="Tải hóa đơn PDF"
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
        onPaid={() => {
          void queryClient.invalidateQueries({ queryKey: ['order', 'detail', code] })
          void queryClient.invalidateQueries({ queryKey: ['orders', 'mine'] })
        }}
      />

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => cancelMutation.mutate()}
        title="Xác nhận hủy đơn hàng"
        message="Bạn có chắc chắn muốn hủy đơn hàng này?"
        confirmText="Hủy đơn"
        confirmVariant="danger"
        isSubmitting={cancelMutation.isPending}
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
