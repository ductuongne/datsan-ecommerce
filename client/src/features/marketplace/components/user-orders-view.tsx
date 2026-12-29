'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, RotateCcw, ShoppingBag } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Pagination,
  Skeleton,
  StatusBadge,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import { UserBookingsView } from '@/features/booking-o2o/components/user-bookings-view'
import { PAYMENT_STATUS_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { VietQrPaymentModal } from '@/features/match-payment/components/viet-qr-payment-modal'
import { FULFILLMENT_LABELS } from '../schemas/shop.schema'
import { listOrders } from '../services/order.service'
import { ReturnRequestsPanel } from './return-requests-panel'
import type { OrderDetailItem, OrderStatus } from '@/types/shop'

type OrderSection = 'BOOKINGS' | 'PRODUCTS' | 'RETURNS'

const ORDER_TABS: ReadonlyArray<{ value: OrderStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'PENDING', label: 'Chờ xử lý' },
  { value: 'CONFIRMED', label: 'Đã xác nhận' },
  { value: 'PREPARING', label: 'Đang chuẩn bị' },
  { value: 'SHIPPING', label: 'Đang giao' },
  { value: 'DELIVERED', label: 'Đã giao' },
  { value: 'COMPLETED', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã hủy' },
]

export function UserOrdersView() {
  const queryClient = useQueryClient()
  const searchParams = useSearchParams()
  const tabParam = searchParams.get('tab')
  const initialSection: OrderSection =
    tabParam === 'bookings'
      ? 'BOOKINGS'
      : tabParam === 'returns'
        ? 'RETURNS'
        : 'PRODUCTS'
  const [section, setSection] = useState<OrderSection>(initialSection)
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
    enabled: section === 'PRODUCTS',
  })

  const orders = ordersQuery.data?.data ?? []
  const meta = ordersQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Đơn hàng của tôi</h1>
          <p className="mt-1 text-micro text-secondary">
            Quản lý riêng đơn đặt sân (bao gồm lịch đã hủy/hoàn tiền) và đơn mua, thuê sản phẩm.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 rounded-xl bg-surface-subtle p-1.5 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setSection('BOOKINGS')}
            className={cn(
              'inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-label font-bold',
              section === 'BOOKINGS'
                ? 'bg-booking text-on-brand'
                : 'text-secondary hover:bg-surface-muted hover:text-primary',
            )}
          >
            <CalendarDays className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Đơn hàng đặt sân</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('PRODUCTS')}
            className={cn(
              'inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-label font-bold',
              section === 'PRODUCTS'
                ? 'bg-shop text-on-brand'
                : 'text-secondary hover:bg-surface-muted hover:text-primary',
            )}
          >
            <ShoppingBag className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Đơn hàng sản phẩm & thuê đồ</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('RETURNS')}
            className={cn(
              'inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-label font-bold',
              section === 'RETURNS'
                ? 'bg-shop text-on-brand'
                : 'text-secondary hover:bg-surface-muted hover:text-primary',
            )}
          >
            <RotateCcw className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Yêu cầu trả hàng</span>
          </button>
        </div>
      </section>

      {section === 'BOOKINGS' ? (
        <UserBookingsView embedded />
      ) : section === 'RETURNS' ? (
        <ReturnRequestsPanel mode="user" />
      ) : (
        <>
          <section className="flex flex-wrap gap-2 rounded-lg bg-surface p-4">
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
              description={getApiErrorMessage(ordersQuery.error, 'Vui lòng thử lại sau.')}
              action={
                <Button variant="shop" onClick={() => void ordersQuery.refetch()}>
                  Thử lại
                </Button>
              }
            />
          ) : orders.length === 0 ? (
            <EmptyState
              title={
                statusFilter === 'CANCELLED'
                  ? 'Chưa có đơn sản phẩm nào bị hủy'
                  : 'Chưa có đơn hàng sản phẩm nào'
              }
              description={
                statusFilter === 'CANCELLED'
                  ? 'Nếu bạn vừa hủy lịch đặt sân, hãy xem ở mục "Đơn hàng đặt sân".'
                  : 'Hãy ghé cửa hàng để chọn mua hoặc thuê dụng cụ thể thao.'
              }
              action={
                statusFilter === 'CANCELLED' ? (
                  <Button variant="booking" onClick={() => setSection('BOOKINGS')}>
                    Xem đơn đặt sân
                  </Button>
                ) : (
                  <Link href="/shop">
                    <Button variant="shop">Mua sắm ngay</Button>
                  </Link>
                )
              }
            />
          ) : (
            <div className="flex flex-col gap-4">
              {orders.map((order) => {
                const canPay =
                  order.paymentStatus === 'PENDING' &&
                  order.status !== 'CANCELLED' &&
                  order.booking?.status !== 'PENDING_HOLD'
                const pendingReturnCount = (order.items ?? []).reduce(
                  (sum, it) =>
                    sum +
                    (it.returnRequests?.filter((r) => r.status === 'PENDING').length ?? 0),
                  0,
                )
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
                        <StatusBadge domain="order" status={order.status} />
                        <Badge
                          variant={order.paymentStatus === 'PAID' ? 'success' : 'neutral'}
                        >
                          {PAYMENT_STATUS_LABELS[order.paymentStatus]}
                        </Badge>
                        {pendingReturnCount > 0 ? (
                          <Badge variant="neutral">
                            {pendingReturnCount} YC trả đang chờ duyệt
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-micro text-secondary">
                        {order.shop?.name ?? `Shop #${order.shopId}`} |{' '}
                        {FULFILLMENT_LABELS[order.fulfillmentType]} |{' '}
                        <span className="font-mono tabular-nums">
                          {formatDateTimeVi(order.createdAt)}
                        </span>
                      </p>
                      {order.status === 'CANCELLED' && order.cancelReason ? (
                        <p className="text-micro text-error">
                          Lý do hủy: {order.cancelReason}
                        </p>
                      ) : null}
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
                <Pagination
                  page={meta.page}
                  totalPages={meta.totalPages}
                  onPageChange={setPage}
                />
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
        </>
      )}
    </div>
  )
}
