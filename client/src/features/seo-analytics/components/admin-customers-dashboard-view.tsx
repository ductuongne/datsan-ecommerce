'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { useQuery } from '@tanstack/react-query'
import {
  Badge,
  Button,
  EmptyState,
  Skeleton,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import { getCustomerAnalytics } from '../services/analytics.service'
import {
  createPresetDateRange,
  DashboardDateRangePicker,
  resolveApiDateRange,
  type DashboardDateRangeValue,
} from './dashboard-date-range-picker'

const NewBuyersDailyEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.NewBuyersDailyEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)

export function AdminCustomersDashboardView() {
  const [dateRange, setDateRange] = useState<DashboardDateRangeValue>(() =>
    createPresetDateRange(180),
  )

  const { from, to, cacheKey, label } = resolveApiDateRange(dateRange)

  const customersQuery = useQuery({
    queryKey: ['admin', 'analytics', 'customers', cacheKey],
    queryFn: () => getCustomerAnalytics({ from, to }),
  })

  const data = customersQuery.data
  const summary = data?.summary

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary">
              Bảng điều khiển Khách hàng
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Theo dõi khách mua, khách mới, tỷ lệ quay lại và top 10 khách chi tiêu cao (múi giờ +07:00).
            </p>
          </div>
          <DashboardDateRangePicker value={dateRange} onChange={setDateRange} />
        </div>
      </section>

      {customersQuery.isLoading ? (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28 w-full" rounded="lg" />
            ))}
          </div>
          <Skeleton className="h-72 w-full" rounded="lg" />
          <Skeleton className="h-64 w-full" rounded="lg" />
        </div>
      ) : customersQuery.isError ? (
        <EmptyState
          title="Không thể tải số liệu khách hàng"
          description={getApiErrorMessage(customersQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="booking" onClick={() => void customersQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard
              label="Tổng khách mua"
              value={(summary?.totalBuyers ?? 0).toLocaleString('vi-VN')}
              subtext={`Tài khoản có giao dịch đã thanh toán (${label})`}
            />
            <StatCard
              label="Khách mới"
              value={(summary?.newBuyers ?? 0).toLocaleString('vi-VN')}
              tone="booking"
              subtext="Đơn đã thanh toán đầu tiên nằm trong kỳ"
            />
            <StatCard
              label="Tỷ lệ quay lại"
              value={`${summary?.repeatRatePercent ?? 0}%`}
              tone="shop"
              subtext={`${(summary?.repeatBuyers ?? 0).toLocaleString('vi-VN')} / ${(summary?.totalBuyers ?? 0).toLocaleString('vi-VN')} khách có từ 2 lần mua trở lên`}
            />
          </section>

          <section className="flex flex-col gap-3 rounded-lg bg-surface p-6">
            <div>
              <h2 className="text-h2 font-bold text-primary">
                Khách mới theo ngày
              </h2>
              <p className="mt-1 text-micro text-secondary">
                Số tài khoản thực hiện giao dịch đã thanh toán đầu tiên mỗi ngày trong kỳ.
              </p>
            </div>
            <NewBuyersDailyEChart series={data?.newBuyersSeries ?? []} />
            <p className="text-micro text-secondary">
              Đơn vị: số khách hàng mới mỗi ngày (múi giờ +07:00). Chỉ tính Booking và Order đã thanh toán, không bị hủy.
            </p>
          </section>

          <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-h2 font-bold text-primary">
                  Top 10 khách chi tiêu trong kỳ
                </h2>
                <p className="mt-1 text-micro text-secondary">
                  Xếp hạng theo tổng chi tiêu thực tế (đã trừ hoàn tiền trả hàng).
                </p>
              </div>
              <Badge variant="neutral">Top 10 theo chi tiêu</Badge>
            </div>

            {(data?.topSpenders ?? []).length === 0 ? (
              <p className="text-micro text-secondary">
                Chưa phát sinh giao dịch đã thanh toán nào trong kỳ đã chọn.
              </p>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Hạng</TableHeaderCell>
                    <TableHeaderCell>Khách hàng</TableHeaderCell>
                    <TableHeaderCell>Số lần mua</TableHeaderCell>
                    <TableHeaderCell>Tiền sân</TableHeaderCell>
                    <TableHeaderCell>Tiền đơn hàng</TableHeaderCell>
                    <TableHeaderCell>Tổng chi tiêu</TableHeaderCell>
                    <TableHeaderCell>Lần mua gần nhất</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(data?.topSpenders ?? []).map((customer, index) => (
                    <TableRow key={customer.userId}>
                      <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-secondary">
                        #{index + 1}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-primary">
                            {customer.fullName}
                          </span>
                          {customer.isNewBuyer ? (
                            <Badge variant="success">Khách mới</Badge>
                          ) : null}
                          {customer.isRepeatBuyer ? (
                            <Badge variant="shop">Quay lại</Badge>
                          ) : null}
                        </div>
                        <p className="text-micro text-secondary">
                          {customer.email} · {customer.phoneNumber}
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <p className="font-mono font-bold tabular-nums text-primary">
                          {customer.purchaseCount} lần
                        </p>
                        <p className="text-micro text-secondary">
                          {customer.bookingCount} sân · {customer.orderCount} đơn
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono tabular-nums text-booking">
                        {formatVnd(customer.bookingSpent)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono tabular-nums text-shop">
                        {formatVnd(customer.orderSpent)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-primary">
                        {formatVnd(customer.totalSpent)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono tabular-nums text-secondary">
                        {formatDateTimeVi(customer.lastPurchaseAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}

            <p className="text-micro text-secondary">
              Quy ước: Order có gắn bookingId được gộp với Booking đó thành 1 lần mua khi đếm lượt quay lại; chi tiêu vẫn cộng đủ tiền cả hai. Đơn ghép kèo tính theo chủ đơn.
            </p>
          </section>
        </>
      )}
    </div>
  )
}
