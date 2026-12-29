'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { MapPin, ShieldAlert, Store } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  getButtonClassName,
} from '@/components/ui'
import { apiFetch, getApiErrorMessage } from '@/lib/api'
import { formatDateTimeVi, formatDisplayIp } from '@/lib/format'
import { listVenues } from '@/features/booking-o2o/services/venue.service'
import { listShops } from '@/features/marketplace/services/shop.service'
import { getOperationalSafety } from '../services/analytics.service'
import {
  createPresetDateRange,
  DashboardDateRangePicker,
  resolveApiDateRange,
  type DashboardDateRangeValue,
} from './dashboard-date-range-picker'
import { OperationalSafetySummary } from './dashboard-summary-charts'
import type { SecurityAuditLogItem } from '@/types/auth'

const OperationalSafetyEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.OperationalSafetyEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)
const SafetyDailyTrendEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.SafetyDailyTrendEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)

export function AdminOperationsDashboardView() {
  const router = useRouter()
  const [dateRange, setDateRange] = useState<DashboardDateRangeValue>(() =>
    createPresetDateRange(30),
  )
  const [last24hIso] = useState(() =>
    new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  )

  const { from, to, cacheKey } = resolveApiDateRange(dateRange)

  const pendingVenuesQuery = useQuery({
    queryKey: ['admin', 'pending-count', 'venues'],
    queryFn: () => listVenues({ includeAll: true, status: 'PENDING', limit: 1 }),
  })
  const pendingShopsQuery = useQuery({
    queryKey: ['admin', 'pending-count', 'shops'],
    queryFn: () => listShops({ includeAll: true, status: 'PENDING', limit: 1 }),
  })
  const criticalAuditQuery = useQuery({
    queryKey: ['admin', 'pending-count', 'critical-audit', last24hIso],
    queryFn: () =>
      apiFetch<SecurityAuditLogItem[]>(
        `/identity/audit-logs?severity=CRITICAL&from=${encodeURIComponent(last24hIso)}&page=1&limit=1`,
      ),
  })
  const safetyQuery = useQuery({
    queryKey: ['admin', 'analytics', 'safety', cacheKey],
    queryFn: () => getOperationalSafety({ from, to }),
  })
  const auditLogsQuery = useQuery({
    queryKey: ['admin', 'audit-logs', 'recent'],
    queryFn: async () => {
      const res = await apiFetch<SecurityAuditLogItem[]>(
        '/identity/audit-logs?page=1&limit=10',
      )
      return res.data
    },
  })

  const pendingVenuesCount = pendingVenuesQuery.data?.meta?.totalItems ?? 0
  const pendingShopsCount = pendingShopsQuery.data?.meta?.totalItems ?? 0
  const criticalAuditCount = criticalAuditQuery.data?.meta?.totalItems ?? 0
  const safety = safetyQuery.data

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary">
              Bảng điều khiển Vận hành &amp; Bảo mật
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Tổng hợp các mục chờ duyệt, cảnh báo bảo mật, tỷ trọng thanh toán, thanh toán lỗi và hủy đơn bất thường (múi giờ +07:00).
            </p>
          </div>
          <DashboardDateRangePicker value={dateRange} onChange={setDateRange} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/admin/payments?status=FAILED&from=${dateRange.fromDate}&to=${dateRange.toDate}`}
            className={getButtonClassName({ variant: 'danger' })}
          >
            Đối soát giao dịch lỗi
          </Link>
          <Link
            href="/admin/security"
            className={getButtonClassName({ variant: 'secondary' })}
          >
            Mở nhật ký bảo mật
          </Link>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Link
          href="/admin/venues"
          className="flex items-center justify-between gap-3 rounded-lg bg-surface p-5 hover:bg-surface-subtle"
        >
          <div>
            <p className="text-micro font-bold text-secondary">Cụm sân chờ duyệt</p>
            <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
              {pendingVenuesQuery.isLoading ? '-' : pendingVenuesCount}
            </p>
            <p className="mt-1 text-micro text-secondary">Bấm để duyệt cụm sân</p>
          </div>
          <MapPin
            className={pendingVenuesCount > 0 ? 'h-5 w-5 text-shop' : 'h-5 w-5 text-booking'}
            strokeWidth={1.75}
          />
        </Link>
        <Link
          href="/admin/shops"
          className="flex items-center justify-between gap-3 rounded-lg bg-surface p-5 hover:bg-surface-subtle"
        >
          <div>
            <p className="text-micro font-bold text-secondary">Gian hàng chờ duyệt</p>
            <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
              {pendingShopsQuery.isLoading ? '-' : pendingShopsCount}
            </p>
            <p className="mt-1 text-micro text-secondary">Bấm để duyệt gian hàng</p>
          </div>
          <Store
            className={pendingShopsCount > 0 ? 'h-5 w-5 text-shop' : 'h-5 w-5 text-booking'}
            strokeWidth={1.75}
          />
        </Link>
        <Link
          href="/admin/security"
          className="flex items-center justify-between gap-3 rounded-lg bg-surface p-5 hover:bg-surface-subtle"
        >
          <div>
            <p className="text-micro font-bold text-secondary">Cảnh báo CRITICAL (24h)</p>
            <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
              {criticalAuditQuery.isLoading ? '-' : criticalAuditCount}
            </p>
            <p className="mt-1 text-micro text-secondary">Bấm để mở nhật ký bảo mật</p>
          </div>
          <ShieldAlert
            className={criticalAuditCount > 0 ? 'h-5 w-5 text-error' : 'h-5 w-5 text-booking'}
            strokeWidth={1.75}
          />
        </Link>
      </section>

      <section className="flex flex-col gap-5 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-h2 font-bold text-primary">
              Giám sát an toàn vận hành
            </h2>
            <p className="mt-1 text-micro text-secondary">
              Tỷ trọng thanh toán, lỗi thanh toán, tỷ lệ hủy bất thường, IP nghi ngờ và xu hướng sự cố theo ngày.
            </p>
          </div>
          <Badge variant="neutral">Chỉ lọc theo khoảng ngày</Badge>
        </div>

        {safetyQuery.isLoading ? (
          <Skeleton className="h-64 w-full" rounded="lg" />
        ) : safetyQuery.isError ? (
          <EmptyState
            title="Không thể tải số liệu an toàn vận hành"
            description={getApiErrorMessage(safetyQuery.error, 'Vui lòng thử lại sau.')}
            action={
              <Button variant="booking" onClick={() => void safetyQuery.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : (
          <>
            <OperationalSafetySummary safety={safety} />

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4 lg:col-span-4">
                <p className="text-label font-bold text-primary">
                  Tỷ trọng trạng thái thanh toán
                </p>
                <OperationalSafetyEChart
                  safety={safety}
                  onSelectPaymentStatus={(status) =>
                    router.push(
                      `/admin/payments?status=${status}&from=${dateRange.fromDate}&to=${dateRange.toDate}`,
                    )
                  }
                />
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:col-span-8">
                <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4">
                  <p className="text-label font-bold text-primary">
                    Mã lỗi thanh toán
                  </p>
                  {(safety?.paymentHealth.errorCodeBreakdown ?? []).length === 0 ? (
                    <p className="text-micro text-secondary">Không có lỗi trong kỳ.</p>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {(safety?.paymentHealth.errorCodeBreakdown ?? []).map((item) => (
                        <Link
                          key={item.errorCode}
                          href={`/admin/payments?status=FAILED&errorCode=${encodeURIComponent(item.errorCode)}&from=${dateRange.fromDate}&to=${dateRange.toDate}`}
                          className="flex items-center justify-between gap-2 rounded bg-surface px-2.5 py-1.5 text-micro hover:bg-error-soft"
                        >
                          <span className="truncate font-mono text-primary">
                            {item.errorCode}
                          </span>
                          <Badge variant="error">{item.count}</Badge>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4">
                  <p className="text-label font-bold text-primary">
                    Top IP tấn công / ABAC
                  </p>
                  {(safety?.securityAudit.topSuspiciousIps ?? []).length === 0 ? (
                    <p className="text-micro text-secondary">Không có IP cảnh báo.</p>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {(safety?.securityAudit.topSuspiciousIps ?? []).slice(0, 6).map((ip) => (
                        <div
                          key={ip.ipAddress}
                          className="flex items-center justify-between gap-2 rounded bg-surface px-2.5 py-1.5 text-micro"
                        >
                          <span className="truncate font-mono text-primary">
                            {formatDisplayIp(ip.ipAddress)}
                          </span>
                          <Badge variant="shop">{ip.incidentCount}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4">
                  <p className="text-label font-bold text-primary">
                    Top IP click ảo
                  </p>
                  {(safety?.clickFraudMonitoring.topFraudIps ?? []).length === 0 ? (
                    <p className="text-micro text-secondary">Chưa phát hiện click ảo.</p>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {(safety?.clickFraudMonitoring.topFraudIps ?? []).slice(0, 6).map((ip) => (
                        <div
                          key={ip.ipAddress}
                          className="flex items-center justify-between gap-2 rounded bg-surface px-2.5 py-1.5 text-micro"
                        >
                          <span className="truncate font-mono text-primary">
                            {formatDisplayIp(ip.ipAddress)}
                          </span>
                          <Badge variant="error">{ip.suspiciousCount}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="flex flex-col gap-2 lg:col-span-7">
                <p className="text-label font-bold text-primary">
                  Xu hướng sự cố vận hành theo ngày
                </p>
                <SafetyDailyTrendEChart trend={safety?.dailyTrend ?? []} />
                <p className="text-micro text-secondary">
                  Đơn vị: số lượng sự cố mỗi ngày gồm lỗi thanh toán, cảnh báo an ninh/click ảo và ca hủy.
                </p>
              </div>

              <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4 lg:col-span-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-label font-bold text-primary">
                    Tài khoản hủy nhiều trong kỳ
                  </p>
                  <Badge variant="neutral">Ngưỡng bất thường: &gt;= 3</Badge>
                </div>
                {(safety?.cancellationMonitoring.topCancellingUsers ?? []).length === 0 ? (
                  <p className="text-micro text-secondary">
                    Chưa ghi nhận tài khoản hủy sân hoặc hủy đơn trong kỳ.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {(safety?.cancellationMonitoring.topCancellingUsers ?? [])
                      .slice(0, 6)
                      .map((u) => (
                        <div
                          key={u.userId}
                          className="flex items-center justify-between gap-2 rounded-md bg-surface px-3 py-2 text-micro"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-bold text-primary">{u.fullName}</p>
                            <p className="truncate text-secondary">{u.email}</p>
                            <p className="truncate text-secondary">
                              {u.cancelledBookings} sân · {u.cancelledOrders} đơn
                            </p>
                          </div>
                          <Badge variant={u.isAbnormal ? 'error' : 'neutral'}>
                            {u.totalCancelled} lần
                          </Badge>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </section>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-h2 font-bold text-primary">
              Nhật ký bảo mật gần đây
            </h2>
            <p className="mt-1 text-micro text-secondary">
              10 sự kiện an ninh và thao tác nhạy cảm mới nhất trên hệ thống.
            </p>
          </div>
          <Link
            href="/admin/security"
            className={getButtonClassName({ variant: 'secondary' })}
          >
            Xem toàn bộ
          </Link>
        </div>

        {auditLogsQuery.isLoading ? (
          <Skeleton className="h-48 w-full" rounded="lg" />
        ) : auditLogsQuery.isError ? (
          <EmptyState
            title="Không thể tải nhật ký bảo mật"
            description={getApiErrorMessage(auditLogsQuery.error, 'Vui lòng thử lại sau.')}
            action={
              <Button variant="booking" onClick={() => void auditLogsQuery.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : (auditLogsQuery.data ?? []).length === 0 ? (
          <p className="text-micro text-secondary">
            Chưa có sự kiện bảo mật nào được ghi nhận.
          </p>
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>ID</TableHeaderCell>
                <TableHeaderCell>Hành động</TableHeaderCell>
                <TableHeaderCell>Tác nhân</TableHeaderCell>
                <TableHeaderCell>Đối tượng</TableHeaderCell>
                <TableHeaderCell>Mức độ</TableHeaderCell>
                <TableHeaderCell>IP</TableHeaderCell>
                <TableHeaderCell>Thời gian</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {(auditLogsQuery.data ?? []).map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums">
                    #{log.id}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono">
                    {log.actionType}
                  </TableCell>
                  <TableCell>{log.user?.email ?? 'system'}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {log.targetEntity}
                    {log.targetId ? ` #${log.targetId}` : ''}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge
                      variant={
                        log.severity === 'CRITICAL'
                          ? 'error'
                          : log.severity === 'WARNING'
                            ? 'shop'
                            : 'success'
                      }
                    >
                      {log.severity}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums text-primary">
                    {formatDisplayIp(log.ipAddress)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums text-secondary">
                    {formatDateTimeVi(log.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  )
}
