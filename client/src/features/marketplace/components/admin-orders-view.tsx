'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { Eye, RotateCcw } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Input,
  PageHeaderCard,
  Pagination,
  SectionCard,
  Select,
  Skeleton,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import { useDebounce } from '@/hooks/use-debounce'
import {
  PAYMENT_STATUS_LABELS,
  SPORT_OPTIONS,
} from '@/features/booking-o2o/schemas/booking.schema'
import { FULFILLMENT_LABELS, ORDER_STATUS_LABELS } from '../schemas/shop.schema'
import { listOrders } from '../services/order.service'
import { OrderDetailModal } from './order-detail-modal'
import { ReturnRequestsPanel } from './return-requests-panel'
import type { SportType } from '@/types/booking'
import type {
  FulfillmentType,
  OrderChannel,
  OrderDetailItem,
  OrderStatus,
  PaymentStatus,
} from '@/types/shop'

const ADMIN_ORDER_TABS = [
  { value: 'ORDERS', label: 'Đơn hàng' },
  { value: 'RETURNS', label: 'Yêu cầu trả hàng' },
] as const

export function AdminOrdersView() {
  const searchParams = useSearchParams()
  const [activeTab, setActiveTab] = useState<'ORDERS' | 'RETURNS'>('ORDERS')
  const [returnSearchSeed, setReturnSearchSeed] = useState('')
  const [returnSearchKey, setReturnSearchKey] = useState(0)

  const handleOpenReturnsForOrder = (orderCode: string) => {
    setReturnSearchSeed(orderCode)
    setReturnSearchKey((k) => k + 1)
    setActiveTab('RETURNS')
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeaderCard
        title="Giám sát đơn hàng & trả hàng toàn sàn"
        description="Hỗ trợ drill-down từ Dashboard BI theo kênh bán, hình thức nhận, khu vực, bộ môn, nguồn UTM và giám sát tranh chấp trả hàng."
      >
        <Tabs
          items={ADMIN_ORDER_TABS}
          value={activeTab}
          accent="shop"
          onChange={(val) => setActiveTab(val as 'ORDERS' | 'RETURNS')}
        />
      </PageHeaderCard>

      {activeTab === 'RETURNS' ? (
        <ReturnRequestsPanel
          key={returnSearchKey}
          mode="admin"
          initialSearch={returnSearchSeed}
        />
      ) : (
        <AdminOrdersViewInner
          key={searchParams.toString()}
          onOpenReturnsForOrder={handleOpenReturnsForOrder}
        />
      )}
    </div>
  )
}

function AdminOrdersViewInner({
  onOpenReturnsForOrder,
}: {
  onOpenReturnsForOrder: (orderCode: string) => void
}) {
  const searchParams = useSearchParams()

  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>(
    () => (searchParams.get('status') as OrderStatus | null) || '',
  )
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>(
    () => (searchParams.get('paymentStatus') as PaymentStatus | null) || '',
  )
  const [channel, setChannel] = useState<OrderChannel | ''>(
    () => (searchParams.get('channel') as OrderChannel | null) || '',
  )
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType | ''>(
    () => (searchParams.get('fulfillmentType') as FulfillmentType | null) || '',
  )
  const [sportType, setSportType] = useState<SportType | ''>(
    () => (searchParams.get('sportType') as SportType | null) || '',
  )
  const [district, setDistrict] = useState(
    () => searchParams.get('district') || '',
  )
  const [utmSource, setUtmSource] = useState(
    () => searchParams.get('utmSource') || '',
  )
  const [search, setSearch] = useState(() => searchParams.get('search') || '')
  const debouncedDistrict = useDebounce(district.trim(), 300)
  const debouncedUtmSource = useDebounce(utmSource.trim(), 300)
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [from, setFrom] = useState(() => searchParams.get('from') || '')
  const [to, setTo] = useState(() => searchParams.get('to') || '')
  const [page, setPage] = useState(1)
  const [detailOrder, setDetailOrder] = useState<OrderDetailItem | null>(null)

  const ordersQuery = useQuery({
    queryKey: [
      'admin',
      'orders',
      statusFilter,
      paymentStatus,
      channel,
      fulfillmentType,
      sportType,
      debouncedDistrict,
      debouncedUtmSource,
      debouncedSearch,
      from,
      to,
      page,
    ],
    queryFn: () =>
      listOrders({
        scope: 'all',
        page,
        limit: 15,
        status: statusFilter || undefined,
        paymentStatus: paymentStatus || undefined,
        channel: channel || undefined,
        fulfillmentType: fulfillmentType || undefined,
        sportType: sportType || undefined,
        district: debouncedDistrict || undefined,
        utmSource: debouncedUtmSource || undefined,
        search: debouncedSearch || undefined,
        from: from || undefined,
        to: to || undefined,
      }),
  })

  const orders = ordersQuery.data?.data ?? []
  const meta = ordersQuery.data?.meta

  const handleReset = () => {
    setStatusFilter('')
    setPaymentStatus('')
    setChannel('')
    setFulfillmentType('')
    setSportType('')
    setDistrict('')
    setUtmSource('')
    setSearch('')
    setFrom('')
    setTo('')
    setPage(1)
  }

  return (
    <div className="flex flex-col gap-6">
      <SectionCard className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-h2 font-bold text-primary">Bộ lọc đơn hàng</h2>
          <Button
            variant="secondary"
            onClick={handleReset}
            leftIcon={<RotateCcw className="h-4 w-4" strokeWidth={1.75} />}
          >
            Đặt lại bộ lọc
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Tìm mã đơn / khách hàng"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="ORD-..., tên hoặc email"
          />
          <Select
            label="Trạng thái đơn"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as OrderStatus | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả trạng thái' },
              ...Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
          />
          <Select
            label="Thanh toán"
            value={paymentStatus}
            onChange={(e) => {
              setPaymentStatus(e.target.value as PaymentStatus | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả' },
              ...Object.entries(PAYMENT_STATUS_LABELS).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
          />
          <Select
            label="Kênh bán"
            value={channel}
            onChange={(e) => {
              setChannel(e.target.value as OrderChannel | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả kênh' },
              { value: 'MARKETPLACE', label: 'Sàn TMĐT (MARKETPLACE)' },
              { value: 'VENUE_PAGE', label: 'Tại sân (VENUE_PAGE)' },
            ]}
          />
          <Select
            label="Hình thức nhận"
            value={fulfillmentType}
            onChange={(e) => {
              setFulfillmentType(e.target.value as FulfillmentType | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả hình thức' },
              { value: 'DELIVERY', label: 'Giao tận nơi' },
              { value: 'PICKUP_AT_VENUE', label: 'Nhận tại sân' },
            ]}
          />
          <Select
            label="Bộ môn sản phẩm"
            value={sportType}
            onChange={(e) => {
              setSportType(e.target.value as SportType | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả bộ môn' },
              ...SPORT_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
            ]}
          />
          <Input
            label="Quận / Khu vực"
            value={district}
            onChange={(e) => {
              setDistrict(e.target.value)
              setPage(1)
            }}
            placeholder="VD: Quận Bình Thạnh"
          />
          <Input
            label="Nguồn UTM"
            value={utmSource}
            onChange={(e) => {
              setUtmSource(e.target.value)
              setPage(1)
            }}
            placeholder="google / facebook / direct"
          />
          <Input
            label="Từ ngày"
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value)
              setPage(1)
            }}
            className="font-mono tabular-nums"
          />
          <Input
            label="Đến ngày"
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value)
              setPage(1)
            }}
            className="font-mono tabular-nums"
          />
        </div>
      </SectionCard>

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
        <EmptyState
          title="Chưa có đơn hàng nào"
          description="Không có đơn hàng khớp bộ lọc hiện tại."
          action={
            <Button variant="secondary" onClick={handleReset}>
              Xóa bộ lọc
            </Button>
          }
        />
      ) : (
        <SectionCard>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã đơn</TableHeaderCell>
                <TableHeaderCell>Shop & Kênh</TableHeaderCell>
                <TableHeaderCell>Hình thức</TableHeaderCell>
                <TableHeaderCell>Tổng tiền</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thời gian</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {orders.map((o) => {
                const pendingReturnCount = (o.items ?? []).reduce(
                  (sum, it) =>
                    sum +
                    (it.returnRequests?.filter((r) => r.status === 'PENDING').length ?? 0),
                  0,
                )
                return (
                <TableRow key={o.id}>
                  <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums">
                    {o.orderCode}
                  </TableCell>
                  <TableCell>
                    <p className="font-bold text-primary">
                      {o.shop?.name ?? `Shop #${o.shopId}`}
                    </p>
                    <p className="text-micro text-secondary">
                      {o.channel === 'VENUE_PAGE' ? 'Phụ trợ tại sân' : 'Sàn TMĐT'}
                    </p>
                  </TableCell>
                  <TableCell>{FULFILLMENT_LABELS[o.fulfillmentType]}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-shop">
                    {formatVnd(o.finalTotal)}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <StatusBadge domain="order" status={o.status} />
                      <Badge
                        variant={
                          o.paymentStatus === 'PAID'
                            ? 'success'
                            : o.paymentStatus === 'FAILED'
                              ? 'error'
                              : 'neutral'
                        }
                      >
                        {PAYMENT_STATUS_LABELS[o.paymentStatus]}
                      </Badge>
                      {pendingReturnCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => onOpenReturnsForOrder(o.orderCode)}
                          className="inline-flex min-h-11 cursor-pointer items-center rounded-md bg-error-soft px-3 py-1 text-label font-bold text-error hover:bg-surface-muted"
                        >
                          {pendingReturnCount} YC trả chờ duyệt
                        </button>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums text-secondary">
                    {formatDateTimeVi(o.createdAt)}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="secondary"
                      onClick={() => setDetailOrder(o)}
                      leftIcon={<Eye className="h-4 w-4" strokeWidth={1.75} />}
                    >
                      Chi tiết
                    </Button>
                  </TableCell>
                </TableRow>
                )
              })}
            </TableBody>
          </Table>
          {meta ? (
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              onPageChange={setPage}
            />
          ) : null}
        </SectionCard>
      )}

      <OrderDetailModal
        order={detailOrder}
        onClose={() => setDetailOrder(null)}
      />
    </div>
  )
}
