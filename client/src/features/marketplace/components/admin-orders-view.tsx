'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import { PAYMENT_STATUS_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { useToast } from '@/providers/toast-provider'
import { FULFILLMENT_LABELS, ORDER_STATUS_LABELS } from '../schemas/shop.schema'
import { cancelOrder, listOrders, updateOrderStatus } from '../services/order.service'
import { OrderDetailModal } from './order-detail-modal'
import type { OrderChannel, OrderDetailItem, OrderStatus, PaymentStatus } from '@/types/shop'

function getNextStatus(order: OrderDetailItem): { status: OrderStatus; label: string } | null {
  if (order.paymentStatus !== 'PAID') return null
  if (order.status === 'PENDING') return { status: 'CONFIRMED', label: 'Xác nhận' }
  if (order.status === 'CONFIRMED') return { status: 'PREPARING', label: 'Chuẩn bị' }
  if (order.status === 'PREPARING') {
    if (order.fulfillmentType === 'PICKUP_AT_VENUE') {
      return { status: 'COMPLETED', label: 'Đã giao tại sân' }
    }
    return { status: 'SHIPPING', label: 'Giao hàng' }
  }
  if (order.status === 'SHIPPING') return { status: 'COMPLETED', label: 'Hoàn thành' }
  return null
}

export function AdminOrdersView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('')
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('')
  const [channel, setChannel] = useState<OrderChannel | ''>('')
  const [page, setPage] = useState(1)
  const [detailOrder, setDetailOrder] = useState<OrderDetailItem | null>(null)
  const [cancelTarget, setCancelTarget] = useState<OrderDetailItem | null>(null)
  const [cancelReason, setCancelReason] = useState('')

  const ordersQuery = useQuery({
    queryKey: ['admin', 'orders', search, statusFilter, paymentStatus, channel, page],
    queryFn: () =>
      listOrders({
        scope: 'all',
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        paymentStatus: paymentStatus || undefined,
        channel: channel || undefined,
        page,
        limit: 15,
      }),
  })

  const updateStatusMutation = useMutation({
    mutationFn: ({ orderId, status }: { orderId: number; status: OrderStatus }) =>
      updateOrderStatus(orderId, { status }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] })
      showToast('Đã cập nhật trạng thái đơn hàng', 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể cập nhật đơn hàng'), 'error')
    },
  })

  const cancelMutation = useMutation({
    mutationFn: ({ orderId, reason }: { orderId: number; reason?: string }) =>
      cancelOrder(orderId, reason ? { cancelReason: reason } : {}),
    onSuccess: () => {
      setCancelTarget(null)
      setCancelReason('')
      void queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] })
      showToast('Đã hủy đơn hàng', 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể hủy đơn hàng'), 'error')
    },
  })

  const orders = ordersQuery.data?.data ?? []
  const meta = ordersQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary md:text-h1">Giám sát đơn hàng toàn sàn</h1>
          <p className="mt-1 text-micro text-secondary">
            Theo dõi, xử lý và can thiệp đơn hàng TMĐT và dịch vụ tại sân.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm theo mã đơn hàng..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />

          <select
            aria-label="Lọc trạng thái đơn"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as OrderStatus | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả trạng thái đơn</option>
            {Object.entries(ORDER_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc trạng thái thanh toán"
            value={paymentStatus}
            onChange={(e) => {
              setPaymentStatus(e.target.value as PaymentStatus | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả thanh toán</option>
            {Object.entries(PAYMENT_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc kênh bán"
            value={channel}
            onChange={(e) => {
              setChannel(e.target.value as OrderChannel | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả kênh bán</option>
            <option value="MARKETPLACE">Sàn TMĐT</option>
            <option value="VENUE_PAGE">Quầy tại sân</option>
          </select>
        </div>
      </section>

      {ordersQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : ordersQuery.isError ? (
        <EmptyState
          title="Không thể tải đơn hàng"
          description={getApiErrorMessage(ordersQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="shop" onClick={() => void ordersQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : orders.length === 0 ? (
        <EmptyState title="Chưa có đơn hàng nào" description="Không có đơn hàng khớp bộ lọc." />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã đơn</TableHeaderCell>
                <TableHeaderCell>Shop</TableHeaderCell>
                <TableHeaderCell>Kênh & Hình thức</TableHeaderCell>
                <TableHeaderCell>Tổng tiền</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thời gian</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {orders.map((o) => {
                const next = getNextStatus(o)
                const canCancel =
                  o.status === 'PENDING' || o.status === 'CONFIRMED' || o.status === 'PREPARING'
                return (
                  <TableRow key={o.id}>
                    <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums">
                      {o.orderCode}
                    </TableCell>
                    <TableCell>{o.shop?.name ?? `Shop #${o.shopId}`}</TableCell>
                    <TableCell>
                      <p className="text-primary">{FULFILLMENT_LABELS[o.fulfillmentType]}</p>
                      <p className="text-micro text-secondary">
                        {o.channel === 'VENUE_PAGE' ? 'Quầy tại sân' : 'Sàn TMĐT'}
                      </p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-shop">
                      {formatVnd(o.finalTotal)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={o.status === 'CANCELLED' ? 'error' : 'shop'}>
                          {ORDER_STATUS_LABELS[o.status]}
                        </Badge>
                        <Badge variant={o.paymentStatus === 'PAID' ? 'success' : 'neutral'}>
                          {PAYMENT_STATUS_LABELS[o.paymentStatus]}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono tabular-nums text-secondary">
                      {formatDateTimeVi(o.createdAt)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" onClick={() => setDetailOrder(o)}>
                          Chi tiết
                        </Button>
                        {next ? (
                          <Button
                            variant="shop"
                            disabled={updateStatusMutation.isPending}
                            onClick={() =>
                              updateStatusMutation.mutate({ orderId: o.id, status: next.status })
                            }
                          >
                            {next.label}
                          </Button>
                        ) : null}
                        {canCancel ? (
                          <Button
                            variant="danger"
                            disabled={cancelMutation.isPending}
                            onClick={() => {
                              setCancelTarget(o)
                              setCancelReason('')
                            }}
                          >
                            Hủy đơn
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </section>
      )}

      <OrderDetailModal order={detailOrder} onClose={() => setDetailOrder(null)} />

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => {
          setCancelTarget(null)
          setCancelReason('')
        }}
        title={`Hủy đơn hàng - ${cancelTarget?.orderCode ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!cancelTarget) return
            cancelMutation.mutate({
              orderId: cancelTarget.id,
              reason: cancelReason.trim() || undefined,
            })
          }}
          className="flex flex-col gap-4"
        >
          <Textarea
            label="Lý do hủy đơn"
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Nhập lý do hủy đơn (nếu có)..."
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setCancelTarget(null)
                setCancelReason('')
              }}
            >
              Đóng
            </Button>
            <Button type="submit" variant="danger" disabled={cancelMutation.isPending}>
              {cancelMutation.isPending ? 'Đang hủy...' : 'Xác nhận hủy đơn'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
