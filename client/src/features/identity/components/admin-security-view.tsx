'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Eye, RotateCcw } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Modal,
  Pagination,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { formatDateTimeVi } from '@/lib/format'
import { listSecurityAuditLogs } from '../services/admin-user.service'
import type { SecurityActionType, SecurityAuditLogItem, SeverityLevel } from '@/types/auth'

const SECURITY_ACTION_LABELS: Record<SecurityActionType, string> = {
  LOGIN_SUCCESS: 'Đăng nhập thành công',
  LOGIN_FAILED: 'Đăng nhập thất bại',
  ACCOUNT_LOCKED: 'Khóa tài khoản tạm thời',
  PASSWORD_CHANGED: 'Đổi mật khẩu',
  ABAC_DENIED: 'Từ chối truy cập (ABAC)',
  WALLET_TOPUP: 'Nạp tiền ví',
  WALLET_DEDUCT: 'Trừ tiền ví',
  WALLET_REFUND: 'Hoàn tiền ví',
  APPROVE_VENUE: 'Duyệt cụm sân',
  SUSPEND_VENUE: 'Tạm ngưng cụm sân',
  APPROVE_SHOP: 'Duyệt cửa hàng',
  SUSPEND_SHOP: 'Tạm ngưng cửa hàng',
  UPDATE_COMMISSION: 'Cập nhật hoa hồng',
  HIDE_REVIEW: 'Ẩn đánh giá',
}

function formatDisplayIp(ip: string | null | undefined): string {
  const trimmed = ip?.trim()
  if (!trimmed) return 'Không xác định'
  if (trimmed === '::1') return '127.0.0.1 (::1)'
  if (trimmed.startsWith('::ffff:')) return trimmed.slice(7)
  return trimmed
}

function toLocalYmd(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function AdminSecurityView() {
  const [actionType, setActionType] = useState<SecurityActionType | ''>('')
  const [severity, setSeverity] = useState<SeverityLevel | ''>('')
  const [userIdInput, setUserIdInput] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [detailLog, setDetailLog] = useState<SecurityAuditLogItem | null>(null)

  const today = toLocalYmd(new Date())
  const parsedUserId = /^\d+$/.test(userIdInput.trim()) ? Number(userIdInput.trim()) : undefined
  const isInvalidDateRange = Boolean(from && to && from > to)

  const logsQuery = useQuery({
    queryKey: [
      'admin',
      'security-logs',
      actionType,
      severity,
      parsedUserId ?? null,
      from,
      to,
      page,
    ],
    queryFn: () =>
      listSecurityAuditLogs({
        page,
        limit: 20,
        actionType: actionType || undefined,
        severity: severity || undefined,
        userId: parsedUserId && parsedUserId > 0 ? parsedUserId : undefined,
        from: from || undefined,
        to: to || undefined,
      }),
    enabled: !isInvalidDateRange,
  })

  const logs = logsQuery.data?.data ?? []
  const meta = logsQuery.data?.meta

  const handleQuickRange = (days: 0 | 7 | 30 | 'all') => {
    setPage(1)
    if (days === 'all') {
      setFrom('')
      setTo('')
      return
    }
    const now = new Date()
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days)
    setFrom(toLocalYmd(start))
    setTo(toLocalYmd(now))
  }

  const handleResetFilters = () => {
    setActionType('')
    setSeverity('')
    setUserIdInput('')
    setFrom('')
    setTo('')
    setPage(1)
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-h2 font-bold text-primary">Nhật ký bảo mật hệ thống</h1>
            <p className="mt-1 text-micro text-secondary">
              Tra cứu toàn bộ sự kiện SecurityAuditLog, cảnh báo ABAC và đăng nhập bất thường.
            </p>
          </div>
          {meta ? (
            <span className="font-mono text-label font-bold tabular-nums text-secondary">
              {meta.totalItems} bản ghi
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Select
            label="Hành động"
            value={actionType}
            onChange={(e) => {
              setActionType(e.target.value as SecurityActionType | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả hành động' },
              ...Object.entries(SECURITY_ACTION_LABELS).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
          />

          <Select
            label="Mức độ"
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value as SeverityLevel | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả mức độ' },
              { value: 'INFO', label: 'INFO' },
              { value: 'WARNING', label: 'WARNING' },
              { value: 'CRITICAL', label: 'CRITICAL' },
            ]}
          />

          <Input
            label="ID người dùng"
            type="number"
            min={1}
            value={userIdInput}
            onChange={(e) => {
              setUserIdInput(e.target.value)
              setPage(1)
            }}
            placeholder="VD: 12"
          />

          <Input
            label="Từ ngày"
            type="date"
            value={from}
            max={to || today}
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
            min={from}
            max={today}
            onChange={(e) => {
              setTo(e.target.value)
              setPage(1)
            }}
            className="font-mono tabular-nums"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => handleQuickRange(0)}>
              Hôm nay
            </Button>
            <Button type="button" variant="secondary" onClick={() => handleQuickRange(7)}>
              7 ngày
            </Button>
            <Button type="button" variant="secondary" onClick={() => handleQuickRange(30)}>
              30 ngày
            </Button>
            <Button type="button" variant="secondary" onClick={() => handleQuickRange('all')}>
              Toàn bộ
            </Button>
          </div>

          <Button
            type="button"
            variant="secondary"
            onClick={handleResetFilters}
            leftIcon={<RotateCcw className="h-4 w-4" strokeWidth={1.75} />}
          >
            Đặt lại bộ lọc
          </Button>
        </div>

        {isInvalidDateRange ? (
          <p className="text-micro font-bold text-error">
            Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.
          </p>
        ) : null}
      </section>

      {logsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : logsQuery.isError ? (
        <EmptyState
          title="Không thể tải nhật ký bảo mật"
          description={
            logsQuery.error instanceof ApiClientError
              ? logsQuery.error.message
              : 'Vui lòng thử lại sau.'
          }
          action={
            <Button variant="booking" onClick={() => void logsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : logs.length === 0 ? (
        <EmptyState
          title="Chưa có nhật ký bảo mật"
          description="Không có bản ghi nào khớp bộ lọc hiện tại."
          action={
            <Button variant="secondary" onClick={handleResetFilters}>
              Xóa bộ lọc
            </Button>
          }
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>ID</TableHeaderCell>
                <TableHeaderCell>Hành động</TableHeaderCell>
                <TableHeaderCell>Tác nhân</TableHeaderCell>
                <TableHeaderCell>Đối tượng</TableHeaderCell>
                <TableHeaderCell>Mức độ</TableHeaderCell>
                <TableHeaderCell>IP</TableHeaderCell>
                <TableHeaderCell>Chi tiết</TableHeaderCell>
                <TableHeaderCell>Thời gian</TableHeaderCell>
                <TableHeaderCell>Xem</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {logs.map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums">
                    #{log.id}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <p className="font-bold text-primary">
                      {SECURITY_ACTION_LABELS[log.actionType] ?? log.actionType}
                    </p>
                    <p className="font-mono text-micro text-secondary">{log.actionType}</p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {log.user ? (
                      <div>
                        <p className="font-bold text-primary">{log.user.email}</p>
                        <p className="font-mono text-micro text-secondary">
                          #{log.user.id} | {log.user.role}
                        </p>
                      </div>
                    ) : (
                      <span className="text-secondary">system</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono">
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
                  <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-primary">
                    {formatDisplayIp(log.ipAddress)}
                  </TableCell>
                  <TableCell>
                    <p className="max-w-[16rem] truncate" title={log.details}>
                      {log.details}
                    </p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums text-secondary">
                    {formatDateTimeVi(log.createdAt)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setDetailLog(log)}
                      leftIcon={<Eye className="h-4 w-4" strokeWidth={1.75} />}
                    >
                      Chi tiết
                    </Button>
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

      <Modal
        open={Boolean(detailLog)}
        onClose={() => setDetailLog(null)}
        title={`Chi tiết nhật ký #${detailLog?.id ?? ''}`}
        maxWidthClassName="max-w-2xl"
      >
        {detailLog ? (
          <div className="flex flex-col gap-3 text-micro">
            <div className="grid grid-cols-1 gap-3 rounded-lg bg-surface-subtle p-4 sm:grid-cols-2">
              <div>
                <p className="text-secondary">Hành động</p>
                <p className="font-bold text-primary">
                  {SECURITY_ACTION_LABELS[detailLog.actionType] ?? detailLog.actionType}
                </p>
              </div>
              <div>
                <p className="text-secondary">Địa chỉ IP</p>
                <p className="font-mono font-bold tabular-nums text-primary">
                  {formatDisplayIp(detailLog.ipAddress)}
                </p>
              </div>
              <div>
                <p className="text-secondary">Tác nhân</p>
                <p className="font-bold text-primary">
                  {detailLog.user ? `${detailLog.user.fullName} (${detailLog.user.email})` : 'system'}
                </p>
              </div>
              <div>
                <p className="text-secondary">Thời gian</p>
                <p className="font-mono font-bold tabular-nums text-primary">
                  {formatDateTimeVi(detailLog.createdAt)}
                </p>
              </div>
            </div>

            <div className="rounded-lg bg-surface-subtle p-4">
              <p className="text-secondary">Chi tiết sự kiện</p>
              <p className="mt-1 break-words text-body text-primary">{detailLog.details}</p>
            </div>

            <div className="rounded-lg bg-surface-subtle p-4">
              <p className="text-secondary">User-Agent</p>
              <p className="mt-1 break-all font-mono text-micro text-primary">
                {detailLog.userAgent || 'Không có thông tin'}
              </p>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
