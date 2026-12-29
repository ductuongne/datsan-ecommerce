'use client'

import { Badge, Button, Modal, StatusBadge } from '@/components/ui'
import { formatDateTimeVi, formatDateVi, formatTimeRange, formatVnd } from '@/lib/format'
import { PAYMENT_STATUS_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { FULFILLMENT_LABELS } from '../schemas/shop.schema'
import type { OrderDetailItem } from '@/types/shop'

interface OrderDetailModalProps {
  order: OrderDetailItem | null
  onClose: () => void
}

export function OrderDetailModal({ order, onClose }: OrderDetailModalProps) {
  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      title={order ? `Chi tiết đơn hàng ${order.orderCode}` : 'Chi tiết đơn hàng'}
      maxWidthClassName="max-w-2xl"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Đóng
        </Button>
      }
    >
      {order ? (
        <div className="flex flex-col gap-4 text-micro">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-subtle p-3">
            <div>
              <p className="font-bold text-primary">
                {order.shop?.name ?? `Shop #${order.shopId}`}
              </p>
              <p className="text-secondary">
                {FULFILLMENT_LABELS[order.fulfillmentType]} |{' '}
                <span className="font-mono tabular-nums">{formatDateTimeVi(order.createdAt)}</span>
              </p>
              {order.deliveredAt ? (
                <p className="text-secondary">
                  Đã giao:{' '}
                  <span className="font-mono tabular-nums">
                    {formatDateTimeVi(order.deliveredAt)}
                  </span>
                </p>
              ) : null}
              {order.completedAt ? (
                <p className="text-booking">
                  Hoàn tất:{' '}
                  <span className="font-mono tabular-nums">
                    {formatDateTimeVi(order.completedAt)}
                  </span>
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <StatusBadge domain="order" status={order.status} />
              <Badge variant={order.paymentStatus === 'PAID' ? 'success' : 'neutral'}>
                {PAYMENT_STATUS_LABELS[order.paymentStatus]}
              </Badge>
            </div>
          </div>

          {order.user ? (
            <div className="rounded-lg bg-surface-subtle p-3">
              <p className="font-bold text-primary">Khách hàng</p>
              <p className="mt-1 text-primary">
                {order.user.fullName} · {order.user.phoneNumber}
              </p>
              <p className="text-secondary">{order.user.email}</p>
            </div>
          ) : null}

          {order.deliveryInfo ? (
            <div className="rounded-lg bg-surface-subtle p-3">
              <p className="font-bold text-primary">Địa chỉ giao hàng</p>
              <p className="mt-1 text-primary">
                {order.deliveryInfo.receiverName} · {order.deliveryInfo.phoneNumber}
              </p>
              <p className="text-secondary">
                {order.deliveryInfo.fullAddress}, {order.deliveryInfo.district},{' '}
                {order.deliveryInfo.province}
              </p>
            </div>
          ) : order.pickupInfo ? (
            <div className="rounded-lg bg-surface-subtle p-3">
              <p className="font-bold text-primary">Thông tin nhận tại sân</p>
              <p className="mt-1 text-primary">
                {order.pickupInfo.receiverName} · {order.pickupInfo.phoneNumber}
              </p>
              {order.venue ? (
                <p className="text-secondary">
                  Cụm sân: {order.venue.name} ({order.venue.district})
                </p>
              ) : null}
              {order.pickupInfo.pickupNote ? (
                <p className="text-secondary">Ghi chú nhận đồ: {order.pickupInfo.pickupNote}</p>
              ) : null}
            </div>
          ) : null}

          {order.booking ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-booking-soft p-3 text-booking">
              <div>
                <p className="font-bold">Gắn với lịch đặt sân {order.booking.bookingCode}</p>
                <p className="font-mono tabular-nums">
                  {formatDateVi(order.booking.bookingDate)} |{' '}
                  {formatTimeRange(order.booking.startTime, order.booking.endTime)}
                </p>
              </div>
              <StatusBadge domain="booking" status={order.booking.status} />
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <p className="font-bold text-primary">Danh sách sản phẩm</p>
            {(order.items ?? []).length === 0 ? (
              <p className="text-secondary">Không có dữ liệu chi tiết sản phẩm.</p>
            ) : (
              (order.items ?? []).map((item) => {
                const lineTotal =
                  BigInt(item.unitPrice || '0') *
                  BigInt(item.quantity) *
                  BigInt(item.itemType === 'RENTAL' ? item.rentalSlots : 1)
                const pendingQty = (item.returnRequests ?? [])
                  .filter((r) => r.status === 'PENDING')
                  .reduce((sum, r) => sum + r.quantity, 0)
                const refundedReturns = (item.returnRequests ?? []).filter(
                  (r) => r.status === 'REFUNDED',
                )
                const refundedQty = refundedReturns.reduce((sum, r) => sum + r.quantity, 0)
                const refundedAmt = refundedReturns.reduce(
                  (sum, r) => sum + BigInt(r.refundAmount || '0'),
                  BigInt(0),
                )
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface-subtle p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-primary">{item.productName}</p>
                      <p className="text-secondary">
                        {item.itemType === 'RENTAL'
                          ? `Thuê (${item.rentalSlots} ca)`
                          : 'Mua'}{' '}
                        × {item.quantity} ·{' '}
                        <span className="font-mono tabular-nums">{formatVnd(item.unitPrice)}</span>
                      </p>
                      {pendingQty > 0 || refundedQty > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {pendingQty > 0 ? (
                            <Badge variant="neutral">Đang yêu cầu trả: {pendingQty}</Badge>
                          ) : null}
                          {refundedQty > 0 ? (
                            <Badge variant="success">
                              Đã hoàn trả: {refundedQty} ({formatVnd(refundedAmt)})
                            </Badge>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                    <span className="shrink-0 font-mono font-bold tabular-nums text-primary">
                      {formatVnd(lineTotal)}
                    </span>
                  </div>
                )
              })
            )}
          </div>

          <div className="flex flex-col gap-1.5 rounded-lg bg-surface-subtle p-3">
            <div className="flex justify-between">
              <span className="text-secondary">Tạm tính</span>
              <span className="font-mono tabular-nums text-primary">
                {formatVnd(order.itemsSubTotal)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-secondary">Phí vận chuyển</span>
              <span className="font-mono tabular-nums text-primary">
                {formatVnd(order.shippingFee)}
              </span>
            </div>
            {BigInt(order.voucherDiscount || '0') > BigInt(0) ? (
              <div className="flex justify-between text-shop">
                <span>Giảm giá voucher ({order.voucherCode})</span>
                <span className="font-mono tabular-nums">
                  -{formatVnd(order.voucherDiscount)}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between">
              <span className="text-secondary">Hoa hồng sàn</span>
              <span className="font-mono tabular-nums text-secondary">
                {formatVnd(order.platformCommission)}
              </span>
            </div>
            <div className="mt-1 flex justify-between rounded-md bg-surface px-3 py-2">
              <span className="text-body-bold font-bold text-primary">Tổng thanh toán</span>
              <span className="font-mono text-body-bold font-bold tabular-nums text-shop">
                {formatVnd(order.finalTotal)}
              </span>
            </div>
          </div>

          {order.customerNote ? (
            <div className="rounded-lg bg-surface-subtle p-3">
              <p className="font-bold text-primary">Ghi chú của khách</p>
              <p className="mt-1 text-secondary">{order.customerNote}</p>
            </div>
          ) : null}

          {order.status === 'CANCELLED' && order.cancelReason ? (
            <div className="rounded-lg bg-error-soft p-3 text-error">
              <p className="font-bold">Lý do hủy đơn</p>
              <p className="mt-1">{order.cancelReason}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  )
}
