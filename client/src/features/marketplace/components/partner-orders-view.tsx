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
import { useDebounce } from '@/hooks/use-debounce'
import { PAYMENT_STATUS_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { useToast } from '@/providers/toast-provider'
import { FULFILLMENT_LABELS, ORDER_STATUS_LABELS } from '../schemas/shop.schema'
import { listOrders, updateOrderStatus } from '../services/order.service'
import { OrderDetailModal } from './order-detail-modal'
import type { OrderChannel, OrderDetailItem, OrderStatus, PaymentStatus } from '@/types/shop'

function getNextStatus(order: OrderDetailItem): { status: OrderStatus; label: string } | null {
  if (order.paymentStatus !== 'PAID') return null
  if (order.status === 'PENDING') return { status: 'CONFIRMED', label: 'Xác nhận đơn' }
  if (order.status === 'CONFIRMED') return { status: 'PREPARING', label: 'Chuẩn bị hàng' }
  if (order.status === 'PREPARING') {
    if (order.fulfillmentType === 'PICKUP_AT_VENUE') {
      return { status: 'COMPLETED', label: 'Đã giao tại sân' }
    }
    return { status: 'SHIPPING', label: 'Giao vận chuyển' }
  }
  if (order.status === 'SHIPPING') return { status: 'COMPLETED', label: 'Hoàn thành' }
  return null
}

export function PartnerOrdersView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('')
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('')
  const [channel, setChannel] = useState<OrderChannel | ''>('')
  const [page, setPage] = useState(1)
  const [detailOrder, setDetailOrder] = useState<OrderDetailItem | null>(null)
  const [cancelTarget, setCancelTarget] = useState<OrderDetailItem | null>(null)
  const [cancelReason, setCancelReason] = useState('')

  const ordersQuery = useQuery({
    queryKey: ['partner', 'orders', debouncedSearch, statusFilter, paymentStatus, channel, page],
    queryFn: () =>
      listOrders({
        scope: 'shop',
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
        paymentStatus: paymentStatus || undefined,
        channel: channel || undefined,
        page,
        limit: 15,
      }),
  })

  const updateStatusMutation = useMutation({
    mutationFn: ({
      orderId,
      status,
      cancelReason: reason,
    }: {
      orderId: number
      status: OrderStatus
      cancelReason?: string
    }) =>
      updateOrderStatus(orderId, {
        status,
        ...(reason ? { cancelReason: reason } : {}),
      }),
    onSuccess: () => {
      setCancelTarget(null)
      setCancelReason('')
      void queryClient.invalidateQueries({ queryKey: ['partner', 'orders'] })
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
      void queryClient.invalidateQueries({ queryKey: ['wallet'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'wallet'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'payouts'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'analytics'] })
      showToast('Đã cập nhật trạng thái đơn hàng', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể cập nhật đơn hàng')
      showToast(msg, 'error')
    },
  })

  const orders = ordersQuery.data?.data ?? []
  const meta = ordersQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary md:text-h1">Quản lý đơn hàng Shop</h1>
          <p className="mt-1 text-micro text-secondary">
            Xử lý đơn đặt online và đơn nhận tại quầy dịch vụ sân.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <input
            type="text"
            aria-label="Tìm theo mã đơn hàng"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm theo mã đơn hàng..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />

          <select
            aria-label="Lọc theo trạng thái đơn"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as OrderStatus | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả trạng thái</option>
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
          description={
            getApiErrorMessage(ordersQuery.error, 'Vui lòng thử lại sau.')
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
          description="Không có đơn hàng khớp bộ lọc hiện tại."
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã đơn</TableHeaderCell>
                <TableHeaderCell>Hình thức</TableHeaderCell>
                <TableHeaderCell>Tổng tiền</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thời gian</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {orders.map((order) => {
                const next = getNextStatus(order)
                const canCancel =
                  order.status === 'PENDING' ||
                  order.status === 'CONFIRMED' ||
                  order.status === 'PREPARING'
                return (
                  <TableRow key={order.id}>
                    <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums">
                      {order.orderCode}
                    </TableCell>
                    <TableCell>{FULFILLMENT_LABELS[order.fulfillmentType]}</TableCell>
                    <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-shop">
                      {formatVnd(order.finalTotal)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={order.status === 'CANCELLED' ? 'error' : 'shop'}>
                          {ORDER_STATUS_LABELS[order.status]}
                        </Badge>
                        <Badge variant={order.paymentStatus === 'PAID' ? 'success' : 'neutral'}>
                          {PAYMENT_STATUS_LABELS[order.paymentStatus]}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono tabular-nums text-secondary">
                      {formatDateTimeVi(order.createdAt)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        <Button
                          variant="secondary"
                          className="shrink-0"
                          onClick={() => setDetailOrder(order)}
                        >
                          Chi tiết
                        </Button>
                        {next ? (
                          <Button
                            variant="shop"
                            className="shrink-0"
                            disabled={updateStatusMutation.isPending}
                            onClick={() =>
                              updateStatusMutation.mutate({
                                orderId: order.id,
                                status: next.status,
                              })
                            }
                          >
                            {next.label}
                          </Button>
                        ) : null}
                        {!next &&
                        order.status === 'PENDING' &&
                        order.paymentStatus !== 'PAID' ? (
                          <span className="shrink-0 text-micro text-secondary">
                            Chờ thanh toán
                          </span>
                        ) : null}
                        {canCancel ? (
                          <Button
                            variant="danger"
                            className="shrink-0"
                            onClick={() => setCancelTarget(order)}
                          >
                            Hủy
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
        title={`Hủy đơn hàng ${cancelTarget?.orderCode ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!cancelTarget) return
            updateStatusMutation.mutate({
              orderId: cancelTarget.id,
              status: 'CANCELLED',
              cancelReason: cancelReason.trim() || undefined,
            })
          }}
          className="flex flex-col gap-4"
        >
          <p className="text-body text-secondary">
            {cancelTarget?.paymentStatus === 'PAID'
              ? `Đơn hàng đã thanh toán (${formatVnd(cancelTarget.finalTotal)}). Hủy đơn sẽ tự động hoàn toàn bộ số tiền về ví khách hàng, hoàn tồn kho và nhả voucher.`
              : 'Đơn hàng sẽ bị hủy, hoàn lại tồn kho và nhả voucher (nếu có).'}
          </p>
          <Textarea
            label="Lý do hủy đơn"
            rows={3}
            maxLength={500}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Ví dụ: Sản phẩm tạm hết hàng, khách yêu cầu đổi đơn..."
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={updateStatusMutation.isPending}
              onClick={() => {
                setCancelTarget(null)
                setCancelReason('')
              }}
            >
              Đóng
            </Button>
            <Button
              type="submit"
              variant="danger"
              isLoading={updateStatusMutation.isPending}
              loadingText="Đang hủy đơn..."
            >
              Xác nhận hủy đơn
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
