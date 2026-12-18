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
} from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { useToast } from '@/providers/toast-provider'
import { listShops, updateShopCommission, updateShopStatus } from '../services/shop.service'
import type { ShopItem, ShopStatus } from '@/types/shop'

export function AdminShopsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [statusFilter, setStatusFilter] = useState<ShopStatus | ''>('')
  const [page, setPage] = useState(1)
  const [commissionTarget, setCommissionTarget] = useState<ShopItem | null>(null)
  const [commissionRate, setCommissionRate] = useState('10')

  const shopsQuery = useQuery({
    queryKey: ['admin', 'shops', statusFilter, page],
    queryFn: () =>
      listShops({
        includeAll: true,
        status: statusFilter || undefined,
        page,
        limit: 15,
      }),
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: 'ACTIVE' | 'SUSPENDED' }) =>
      updateShopStatus(id, { status }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'shops'] })
      showToast('Đã cập nhật trạng thái cửa hàng', 'success')
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể cập nhật trạng thái'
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
      const msg = err instanceof ApiClientError ? err.message : 'Không thể cập nhật hoa hồng'
      showToast(msg, 'error')
    },
  })

  const shops = shopsQuery.data?.data ?? []
  const meta = shopsQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Quản lý cửa hàng</h1>
          <p className="mt-1 text-micro text-secondary">
            Kiểm duyệt gian hàng và cấu hình tỷ lệ hoa hồng sàn.
          </p>
        </div>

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
                <TableHeaderCell>Khu vực</TableHeaderCell>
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
                    {s.district}, {s.province}
                  </TableCell>
                  <TableCell className="font-mono font-bold tabular-nums text-shop">
                    {s.commissionRate}%
                  </TableCell>
                  <TableCell>
                    <Badge variant={s.status === 'ACTIVE' ? 'success' : 'neutral'}>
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
                          onClick={() => statusMutation.mutate({ id: s.id, status: 'SUSPENDED' })}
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
    </div>
  )
}
