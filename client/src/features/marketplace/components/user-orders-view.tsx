'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge, Button, EmptyState, Pagination, Skeleton } from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import { PAYMENT_STATUS_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { VietQrPaymentModal } from '@/features/match-payment/components/viet-qr-payment-modal'
import { FULFILLMENT_LABELS, ORDER_STATUS_LABELS } from '../schemas/shop.schema'
import { listOrders } from '../services/order.service'
import type { OrderDetailItem, OrderStatus } from '@/types/shop'

const ORDER_TABS: ReadonlyArray<{ value: OrderStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'PENDING', label: 'Chờ xử lý' },
  { value: 'CONFIRMED', label: 'Đã xác nhận' },
  { value: 'PREPARING', label: 'Đang chuẩn bị' },
  { value: 'SHIPPING', label: 'Đang giao' },
  { value: 'COMPLETED', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã hủy' },
]

export function UserOrdersView() {
  const queryClient = useQueryClient()
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'ALL'>('ALL')
  const [page, setPage] = useState(1)
  const [payingOrder, setPayingOrder] = useState<OrderDetailItem | null>(null)

  const ordersQuery = useQuery({
    queryKey: ['orders', 'mine', statusFilter, page],
    queryFn: () =>
      listOrders({
        page,
        limit: 10,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
      }),
  })

  const orders = ordersQuery.data?.data ?? []
  const meta = ordersQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Đơn hàng của tôi</h1>
          <p className="mt-1 text-micro text-secondary">
            Theo dõi đơn mua dụng cụ thể thao online và đơn thuê đồ tại sân.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {ORDER_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => {
                setStatusFilter(tab.value)
                setPage(1)
              }}
              className={cn(
                'h-11 cursor-pointer rounded-md px-3.5 text-label font-bold',
                statusFilter === tab.value
                  ? 'bg-shop text-on-brand'
                  : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {ordersQuery.isLoading ? (
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 w-full" rounded="lg" />
          ))}
        </div>
      ) : ordersQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách đơn hàng"
          description={
            ordersQuery.error instanceof ApiClientError
              ? ordersQuery.error.message
              : 'Vui lòng thử lại sau.'
          }
          action={
            <Button variant="shop" onClick={() => void ordersQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : orders.length === 0 ? (
        <EmptyState
          title="Chưa có đơn hàng nào"
          description="Hãy ghé cửa hàng để chọn mua hoặc thuê dụng cụ thể thao."
          action={
            <Link href="/shop">
              <Button variant="shop">Mua sắm ngay</Button>
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          {orders.map((order) => {
            const canPay = order.paymentStatus === 'PENDING' && order.status !== 'CANCELLED'
            return (
              <div
                key={order.id}
                className="flex flex-col justify-between gap-4 rounded-lg bg-surface p-5 sm:flex-row sm:items-center"
              >
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-body-bold font-bold tabular-nums text-primary">
                      {order.orderCode}
                    </span>
                    <Badge variant={order.status === 'CANCELLED' ? 'error' : 'shop'}>
                      {ORDER_STATUS_LABELS[order.status]}
                    </Badge>
                    <Badge variant={order.paymentStatus === 'PAID' ? 'success' : 'neutral'}>
                      {PAYMENT_STATUS_LABELS[order.paymentStatus]}
                    </Badge>
                  </div>
                  <p className="text-micro text-secondary">
                    {order.shop?.name ?? `Shop #${order.shopId}`} |{' '}
                    {FULFILLMENT_LABELS[order.fulfillmentType]} |{' '}
                    <span className="font-mono tabular-nums">{formatDateTimeVi(order.createdAt)}</span>
                  </p>
                </div>

                <div className="flex flex-col items-start gap-2 sm:items-end">
                  <p className="font-mono text-h2 font-bold tabular-nums text-shop">
                    {formatVnd(order.finalTotal)}
                  </p>
                  <div className="flex gap-2">
                    {canPay ? (
                      <Button variant="shop" onClick={() => setPayingOrder(order)}>
                        Thanh toán
                      </Button>
                    ) : null}
                    <Link href={`/tai-khoan/orders/${order.orderCode}`}>
                      <Button variant="secondary">Chi tiết</Button>
                    </Link>
                  </div>
                </div>
              </div>
            )
          })}

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </div>
      )}

      {payingOrder ? (
        <VietQrPaymentModal
          open={Boolean(payingOrder)}
          onClose={() => setPayingOrder(null)}
          title={`Thanh toán ${payingOrder.orderCode}`}
          target={{ orderId: payingOrder.id }}
          amount={payingOrder.finalTotal}
          onPaid={() => {
            void queryClient.invalidateQueries({ queryKey: ['orders', 'mine'] })
          }}
        />
      ) : null}
    </div>
  )
}
