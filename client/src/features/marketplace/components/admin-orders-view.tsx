'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Badge,
  EmptyState,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import { PAYMENT_STATUS_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { FULFILLMENT_LABELS, ORDER_STATUS_LABELS } from '../schemas/shop.schema'
import { listOrders } from '../services/order.service'
import type { OrderStatus } from '@/types/shop'

export function AdminOrdersView() {
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('')
  const [page, setPage] = useState(1)

  const ordersQuery = useQuery({
    queryKey: ['admin', 'orders', statusFilter, page],
    queryFn: () =>
      listOrders({
        scope: 'all',
        status: statusFilter || undefined,
        page,
        limit: 15,
      }),
  })

  const orders = ordersQuery.data?.data ?? []
  const meta = ordersQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Giám sát đơn hàng toàn sàn</h1>
          <p className="mt-1 text-micro text-secondary">
            Theo dõi toàn bộ đơn hàng TMĐT và dịch vụ tại sân.
          </p>
        </div>

        <select
          aria-label="Lọc trạng thái đơn"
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
      </section>

      {ordersQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : orders.length === 0 ? (
        <EmptyState title="Chưa có đơn hàng nào" description="Không có đơn hàng khớp bộ lọc." />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã đơn</TableHeaderCell>
                <TableHeaderCell>Shop</TableHeaderCell>
                <TableHeaderCell>Hình thức</TableHeaderCell>
                <TableHeaderCell>Tổng tiền</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thời gian</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-mono font-bold tabular-nums">{o.orderCode}</TableCell>
                  <TableCell>{o.shop?.name ?? `Shop #${o.shopId}`}</TableCell>
                  <TableCell>{FULFILLMENT_LABELS[o.fulfillmentType]}</TableCell>
                  <TableCell className="font-mono font-bold tabular-nums text-shop">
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
                  <TableCell className="font-mono tabular-nums text-secondary">
                    {formatDateTimeVi(o.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </section>
      )}
    </div>
  )
}
