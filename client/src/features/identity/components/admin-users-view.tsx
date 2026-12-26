'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Badge,
  Button,
  ConfirmDialog,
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
import { useToast } from '@/providers/toast-provider'
import { useMe } from '../hooks/use-auth'
import {
  listAdminUsers,
  unlockAdminUser,
  updateAdminUserRole,
  updateAdminUserStatus,
} from '../services/admin-user.service'
import type { AdminUserItem, UserRole, UserStatus } from '@/types/auth'

export function AdminUsersView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const { data: me } = useMe()

  const [q, setQ] = useState('')
  const [role, setRole] = useState<UserRole | ''>('')
  const [status, setStatus] = useState<UserStatus | ''>('')
  const [page, setPage] = useState(1)
  const [banTarget, setBanTarget] = useState<AdminUserItem | null>(null)
  const [banReason, setBanReason] = useState('')
  const [roleTarget, setRoleTarget] = useState<{
    user: AdminUserItem
    nextRole: UserRole
  } | null>(null)

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', q, role, status, page],
    queryFn: () =>
      listAdminUsers({
        page,
        limit: 15,
        q: q.trim() || undefined,
        role: role || undefined,
        status: status || undefined,
      }),
  })

  const roleMutation = useMutation({
    mutationFn: ({ id, nextRole }: { id: number; nextRole: UserRole }) =>
      updateAdminUserRole(id, nextRole),
    onSuccess: () => {
      setRoleTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] })
      showToast('Đã cập nhật vai trò người dùng', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể đổi vai trò')
      showToast(msg, 'error')
    },
  })

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      nextStatus,
      reason,
    }: {
      id: number
      nextStatus: UserStatus
      reason?: string
    }) => updateAdminUserStatus(id, nextStatus, reason),
    onSuccess: () => {
      setBanTarget(null)
      setBanReason('')
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] })
      showToast('Đã cập nhật trạng thái tài khoản', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể cập nhật trạng thái')
      showToast(msg, 'error')
    },
  })

  const unlockMutation = useMutation({
    mutationFn: unlockAdminUser,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] })
      showToast('Đã gỡ khóa đăng nhập tạm thời', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể mở khóa')
      showToast(msg, 'error')
    },
  })

  const users = usersQuery.data?.data ?? []
  const meta = usersQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Quản lý người dùng</h1>
          <p className="mt-1 text-micro text-secondary">
            Tìm kiếm, phân quyền vai trò, khóa/mở khóa tài khoản trên toàn sàn.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm theo tên, email, SĐT..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />

          <select
            aria-label="Lọc vai trò"
            value={role}
            onChange={(e) => {
              setRole(e.target.value as UserRole | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả vai trò</option>
            <option value="USER">USER</option>
            <option value="PARTNER">PARTNER</option>
            <option value="ADMIN">ADMIN</option>
          </select>

          <select
            aria-label="Lọc trạng thái"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as UserStatus | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="BANNED">BANNED</option>
          </select>
        </div>
      </section>

      {usersQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : usersQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách người dùng"
          description={
            getApiErrorMessage(usersQuery.error, 'Vui lòng thử lại sau.')
          }
          action={
            <Button variant="booking" onClick={() => void usersQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>ID</TableHeaderCell>
                <TableHeaderCell>Họ tên, Email & SĐT</TableHeaderCell>
                <TableHeaderCell>Số dư ví</TableHeaderCell>
                <TableHeaderCell>Vai trò</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Ngày tạo</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {users.map((u) => {
                const isSelf = me?.id === u.id
                const isTempLocked = Boolean(
                  u.lockedUntil &&
                    new Date(u.lockedUntil).getTime() > usersQuery.dataUpdatedAt,
                )
                return (
                  <TableRow key={u.id}>
                    <TableCell className="font-mono font-bold tabular-nums">#{u.id}</TableCell>
                    <TableCell>
                      <p className="font-bold text-primary">{u.fullName}</p>
                      <p className="text-micro text-secondary">{u.email}</p>
                      <p className="font-mono text-micro tabular-nums text-secondary">
                        {u.phoneNumber || 'Chưa cập nhật SĐT'}
                      </p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-booking">
                      {formatVnd(u.walletBalance)}
                    </TableCell>
                    <TableCell>
                      <select
                        aria-label={`Vai trò của ${u.fullName}`}
                        value={u.role}
                        disabled={isSelf || roleMutation.isPending}
                        onChange={(e) => {
                          const nextRole = e.target.value as UserRole
                          if (nextRole !== u.role) {
                            setRoleTarget({ user: u, nextRole })
                          }
                        }}
                        className="h-9 rounded-md border border-outline bg-surface px-2 text-micro font-bold text-primary disabled:opacity-50"
                      >
                        <option value="USER">USER</option>
                        <option value="PARTNER">PARTNER</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <Badge variant={u.status === 'ACTIVE' ? 'success' : 'error'}>
                          {u.status}
                        </Badge>
                        {isTempLocked ? (
                          <Badge variant="error">Khóa tạm</Badge>
                        ) : u.failedLoginCount > 0 ? (
                          <span className="font-mono text-micro tabular-nums text-shop">
                            Sai MK: {u.failedLoginCount} lần
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono tabular-nums text-secondary">
                      {formatDateTimeVi(u.createdAt)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          disabled={
                            isSelf ||
                            unlockMutation.isPending ||
                            (u.failedLoginCount === 0 && !u.lockedUntil)
                          }
                          onClick={() => unlockMutation.mutate(u.id)}
                        >
                          Mở khóa tạm
                        </Button>
                        <Button
                          variant={u.status === 'ACTIVE' ? 'danger' : 'booking'}
                          disabled={isSelf || statusMutation.isPending}
                          onClick={() => {
                            setBanTarget(u)
                            setBanReason('')
                          }}
                        >
                          {u.status === 'ACTIVE' ? 'Khóa' : 'Mở khóa'}
                        </Button>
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

      <ConfirmDialog
        open={Boolean(roleTarget)}
        onClose={() => setRoleTarget(null)}
        onConfirm={() => {
          if (!roleTarget) return
          roleMutation.mutate({
            id: roleTarget.user.id,
            nextRole: roleTarget.nextRole,
          })
        }}
        title="Xác nhận đổi vai trò"
        message={`Đổi vai trò của "${roleTarget?.user.email ?? ''}" từ ${roleTarget?.user.role ?? ''} sang ${roleTarget?.nextRole ?? ''}? Phiên đăng nhập hiện tại của người dùng sẽ bị thu hồi.`}
        confirmText="Đổi vai trò"
        isSubmitting={roleMutation.isPending}
      />

      <Modal
        open={Boolean(banTarget)}
        onClose={() => {
          setBanTarget(null)
          setBanReason('')
        }}
        title={banTarget?.status === 'ACTIVE' ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!banTarget) return
            statusMutation.mutate({
              id: banTarget.id,
              nextStatus: banTarget.status === 'ACTIVE' ? 'BANNED' : 'ACTIVE',
              reason: banReason.trim() || undefined,
            })
          }}
          className="flex flex-col gap-4"
        >
          <p className="text-micro text-secondary">
            Xác nhận thay đổi trạng thái tài khoản{' '}
            <strong className="text-primary">{banTarget?.email ?? ''}</strong>?
          </p>
          <Textarea
            label="Lý do (lưu nhật ký kiểm duyệt)"
            rows={3}
            value={banReason}
            onChange={(e) => setBanReason(e.target.value)}
            placeholder="Nhập lý do khóa hoặc mở khóa tài khoản..."
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setBanTarget(null)
                setBanReason('')
              }}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant={banTarget?.status === 'ACTIVE' ? 'danger' : 'booking'}
              disabled={statusMutation.isPending}
            >
              {statusMutation.isPending ? 'Đang xử lý...' : 'Xác nhận'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
