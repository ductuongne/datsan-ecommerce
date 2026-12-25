'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Badge,
  Button,
  EmptyState,
  Input,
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
import { useToast } from '@/providers/toast-provider'
import { listShops, updateShopCommission, updateShopStatus } from '../services/shop.service'
import type { ShopItem, ShopStatus } from '@/types/shop'

export function AdminShopsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [search, setSearch] = useState('')
  const [allowDelivery, setAllowDelivery] = useState<'' | 'true' | 'false'>('')
  const [statusFilter, setStatusFilter] = useState<ShopStatus | ''>('')
  const [page, setPage] = useState(1)
  const [commissionTarget, setCommissionTarget] = useState<ShopItem | null>(null)
  const [commissionRate, setCommissionRate] = useState('10')
  const [suspendTarget, setSuspendTarget] = useState<ShopItem | null>(null)
  const [suspendReason, setSuspendReason] = useState('')

  const shopsQuery = useQuery({
    queryKey: ['admin', 'shops', search, allowDelivery, statusFilter, page],
    queryFn: () =>
      listShops({
        includeAll: true,
        search: search.trim() || undefined,
        allowDelivery: allowDelivery === '' ? undefined : allowDelivery === 'true',
        status: statusFilter || undefined,
        page,
        limit: 15,
      }),
  })

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      status,
      reason,
    }: {
      id: number
      status: 'ACTIVE' | 'SUSPENDED'
      reason?: string
    }) => updateShopStatus(id, { status, ...(reason ? { reason } : {}) }),
    onSuccess: () => {
      setSuspendTarget(null)
      setSuspendReason('')
      void queryClient.invalidateQueries({ queryKey: ['admin', 'shops'] })
      showToast('Đã cập nhật trạng thái cửa hàng', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể cập nhật trạng thái')
      showToast(msg, 'error')
    },
  })

  const commissionMutation = useMutation({
    mutationFn: () => updateShopCommission(commissionTarget!.id, Number(commissionRate)),
    onSuccess: () => {
      setCommissionTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'shops'] })
      showToast('Đã cập nhật tỷ lệ hoa hồng', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể cập nhật hoa hồng')
      showToast(msg, 'error')
    },
  })

  const shops = shopsQuery.data?.data ?? []
  const meta = shopsQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary md:text-h1">Quản lý cửa hàng</h1>
          <p className="mt-1 text-micro text-secondary">
            Kiểm duyệt gian hàng và cấu hình tỷ lệ hoa hồng sàn.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm tên cửa hàng, SĐT..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />

          <select
            aria-label="Lọc hỗ trợ giao hàng"
            value={allowDelivery}
            onChange={(e) => {
              setAllowDelivery(e.target.value as '' | 'true' | 'false')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả hình thức bán</option>
            <option value="true">Có giao hàng tận nơi</option>
            <option value="false">Chỉ bán/thuê tại sân</option>
          </select>

          <select
            aria-label="Lọc trạng thái cửa hàng"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as ShopStatus | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="PENDING">PENDING</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </select>
        </div>
      </section>

      {shopsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : shops.length === 0 ? (
        <EmptyState title="Không có cửa hàng nào" description="Không có gian hàng khớp bộ lọc." />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Cửa hàng</TableHeaderCell>
                <TableHeaderCell>Chủ shop & SĐT</TableHeaderCell>
                <TableHeaderCell>Khu vực</TableHeaderCell>
                <TableHeaderCell>Sản phẩm / Giao hàng</TableHeaderCell>
                <TableHeaderCell>Hoa hồng</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {shops.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-bold text-primary">{s.name}</TableCell>
                  <TableCell>
                    <p className="text-primary">{s.owner?.fullName ?? `User #${s.ownerId}`}</p>
                    <p className="font-mono text-micro tabular-nums text-secondary">
                      {s.phoneNumber}
                    </p>
                  </TableCell>
                  <TableCell>
                    {s.district}, {s.province}
                  </TableCell>
                  <TableCell>
                    <p className="font-mono text-micro font-bold tabular-nums text-primary">
                      {s._count?.products ?? 0} sản phẩm
                    </p>
                    <Badge variant={s.allowDelivery ? 'shop' : 'neutral'}>
                      {s.allowDelivery ? 'Giao tận nơi' : 'Tại sân'}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono font-bold tabular-nums text-shop">
                    {s.commissionRate}%
                  </TableCell>
                  <TableCell>
                    <Badge variant={s.status === 'ACTIVE' ? 'success' : s.status === 'SUSPENDED' ? 'error' : 'neutral'}>
                      {s.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setCommissionTarget(s)
                          setCommissionRate(s.commissionRate)
                        }}
                      >
                        Sửa hoa hồng
                      </Button>
                      {s.status !== 'ACTIVE' ? (
                        <Button
                          variant="booking"
                          disabled={statusMutation.isPending}
                          onClick={() => statusMutation.mutate({ id: s.id, status: 'ACTIVE' })}
                        >
                          Duyệt
                        </Button>
                      ) : (
                        <Button
                          variant="danger"
                          disabled={statusMutation.isPending}
                          onClick={() => {
                            setSuspendTarget(s)
                            setSuspendReason('')
                          }}
                        >
                          Tạm ngưng
                        </Button>
                      )}
                    </div>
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
        open={Boolean(commissionTarget)}
        onClose={() => setCommissionTarget(null)}
        title={`Cập nhật hoa hồng - ${commissionTarget?.name ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            commissionMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <Input
            label="Tỷ lệ hoa hồng (%)"
            type="number"
            min={0}
            max={100}
            step="0.5"
            value={commissionRate}
            onChange={(e) => setCommissionRate(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCommissionTarget(null)}>
              Hủy
            </Button>
            <Button type="submit" variant="shop" disabled={commissionMutation.isPending}>
              {commissionMutation.isPending ? 'Đang lưu...' : 'Cập nhật'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(suspendTarget)}
        onClose={() => {
          setSuspendTarget(null)
          setSuspendReason('')
        }}
        title={`Tạm ngưng cửa hàng - ${suspendTarget?.name ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!suspendTarget) return
            statusMutation.mutate({
              id: suspendTarget.id,
              status: 'SUSPENDED',
              reason: suspendReason.trim() || undefined,
            })
          }}
          className="flex flex-col gap-4"
        >
          <Textarea
            label="Lý do tạm ngưng (lưu nhật ký kiểm duyệt)"
            rows={3}
            value={suspendReason}
            onChange={(e) => setSuspendReason(e.target.value)}
            placeholder="Nhập lý do tạm ngưng gian hàng..."
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setSuspendTarget(null)
                setSuspendReason('')
              }}
            >
              Hủy
            </Button>
            <Button type="submit" variant="danger" disabled={statusMutation.isPending}>
              {statusMutation.isPending ? 'Đang xử lý...' : 'Xác nhận tạm ngưng'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
