'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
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
import { formatDateVi, formatVnd } from '@/lib/format'
import { getMyShop } from '@/features/marketplace/services/shop.service'
import { useToast } from '@/providers/toast-provider'
import { createVoucher, deleteVoucher, listPublicVouchers, updateVoucher } from '../services/voucher.service'
import type { DiscountType, VoucherItem } from '@/types/promo'

export function PartnerVouchersView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [modalOpen, setModalOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<VoucherItem | null>(null)
  const [code, setCode] = useState('')
  const [discountType, setDiscountType] = useState<DiscountType>('FIXED_AMOUNT')
  const [discountValue, setDiscountValue] = useState('20000')
  const [maxDiscountAmt, setMaxDiscountAmt] = useState('')
  const [minOrderValue, setMinOrderValue] = useState('100000')
  const [totalUsageLimit, setTotalUsageLimit] = useState('50')
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [endDate, setEndDate] = useState(() =>
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  )

  const shopQuery = useQuery({
    queryKey: ['partner', 'shop', 'me'],
    queryFn: async () => {
      try {
        return await getMyShop()
      } catch (err) {
        if (err instanceof ApiClientError && err.statusCode === 404) return null
        throw err
      }
    },
  })

  const shop = shopQuery.data

  const vouchersQuery = useQuery({
    queryKey: ['partner', 'vouchers', shop?.id],
    queryFn: () => listPublicVouchers({ shopId: shop!.id, includeAll: true, limit: 50 }),
    enabled: Boolean(shop?.id),
  })

  const createMutation = useMutation({
    mutationFn: () =>
      createVoucher({
        shopId: shop!.id,
        code: code.trim().toUpperCase(),
        voucherCategory: 'SHOP_ONLY',
        appliesTo: 'ORDER',
        discountType,
        discountValue: discountValue.trim(),
        maxDiscountAmt:
          discountType === 'PERCENTAGE' && maxDiscountAmt.trim()
            ? maxDiscountAmt.trim()
            : null,
        minOrderValue: minOrderValue.trim() || '0',
        totalUsageLimit: Number(totalUsageLimit) || 50,
        userUsageLimit: 1,
        startDate: new Date(`${startDate}T00:00:00`).toISOString(),
        endDate: new Date(`${endDate}T23:59:59`).toISOString(),
        isActive: true,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'vouchers'] })
      setModalOpen(false)
      setCode('')
      setMaxDiscountAmt('')
      showToast('Đã tạo mã khuyến mãi mới', 'success')
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể tạo voucher'
      showToast(msg, 'error')
    },
  })

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      updateVoucher(id, { isActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'vouchers'] })
      showToast('Đã cập nhật trạng thái voucher', 'success')
    },
    onError: (err) => {
      showToast(
        err instanceof ApiClientError ? err.message : 'Không thể cập nhật voucher',
        'error',
      )
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteVoucher(id),
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['partner', 'vouchers'] })
      showToast('Đã xóa mã khuyến mãi', 'success')
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể xóa voucher'
      showToast(msg, 'error')
    },
  })

  if (shopQuery.isLoading) {
    return <Skeleton className="h-64 w-full" rounded="lg" />
  }

  if (!shop) {
    return (
      <EmptyState
        title="Bạn chưa khởi tạo gian hàng"
        description="Vui lòng tạo gian hàng trước khi phát hành voucher Shop."
        action={
          <Link href="/partner/shop">
            <Button variant="shop">Tạo gian hàng</Button>
          </Link>
        }
      />
    )
  }

  const handleDiscountTypeChange = (nextType: DiscountType) => {
    setDiscountType(nextType)
    const numeric = Number(discountValue)
    if (nextType === 'PERCENTAGE') {
      if (!discountValue.trim() || !Number.isFinite(numeric) || numeric > 100 || numeric < 1) {
        setDiscountValue('10')
      }
    } else {
      setMaxDiscountAmt('')
      if (!discountValue.trim() || !Number.isFinite(numeric) || numeric <= 100) {
        setDiscountValue('20000')
      }
    }
  }

  const vouchers = vouchersQuery.data?.data ?? []

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Khuyến mãi của Shop</h1>
          <p className="mt-1 text-micro text-secondary">
            Tạo và quản lý mã giảm giá áp dụng cho đơn hàng của {shop.name}.
          </p>
        </div>
        <Button
          variant="shop"
          onClick={() => setModalOpen(true)}
          leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
        >
          Tạo voucher mới
        </Button>
      </section>

      {vouchersQuery.isLoading ? (
        <Skeleton className="h-48 w-full" rounded="lg" />
      ) : vouchers.length === 0 ? (
        <EmptyState
          title="Chưa có mã khuyến mãi nào"
          description="Tạo mã giảm giá đầu tiên để thu hút khách hàng."
        />
      ) : (
        <section className="rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã</TableHeaderCell>
                <TableHeaderCell>Mức giảm</TableHeaderCell>
                <TableHeaderCell>Đơn tối thiểu</TableHeaderCell>
                <TableHeaderCell>Lượt dùng</TableHeaderCell>
                <TableHeaderCell>Hạn dùng</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {vouchers.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="font-mono font-bold text-shop">{v.code}</TableCell>
                  <TableCell className="font-mono font-bold tabular-nums">
                    {v.discountType === 'PERCENTAGE' ? (
                      <span>
                        {v.discountValue}%
                        {v.maxDiscountAmt ? ` (tối đa ${formatVnd(v.maxDiscountAmt)})` : ''}
                      </span>
                    ) : (
                      formatVnd(v.discountValue)
                    )}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">
                    {formatVnd(v.minOrderValue)}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">
                    {v.usedCount}/{v.totalUsageLimit}
                  </TableCell>
                  <TableCell>
                    <Badge variant={v.isActive ? 'success' : 'neutral'}>
                      {formatDateVi(v.endDate)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        disabled={toggleActiveMutation.isPending}
                        onClick={() =>
                          toggleActiveMutation.mutate({
                            id: v.id,
                            isActive: !v.isActive,
                          })
                        }
                      >
                        {v.isActive ? 'Tạm ngưng' : 'Kích hoạt'}
                      </Button>
                      {v.usedCount === 0 ? (
                        <Button
                          variant="danger"
                          onClick={() => setDeleteTarget(v)}
                          leftIcon={<Trash2 className="h-4 w-4" strokeWidth={1.75} />}
                        >
                          Xóa
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Tạo voucher Shop">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (discountType === 'PERCENTAGE') {
              const pct = Number(discountValue)
              if (!Number.isInteger(pct) || pct < 1 || pct > 100) {
                showToast('Phần trăm giảm phải nằm trong khoảng 1 đến 100%', 'error')
                return
              }
            }
            createMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <Input
            label="Mã voucher"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="VD: SHOP20K"
            required
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Loại giảm giá"
              value={discountType}
              onChange={(e) => handleDiscountTypeChange(e.target.value as DiscountType)}
              options={[
                { value: 'FIXED_AMOUNT', label: 'Số tiền cố định (VND)' },
                { value: 'PERCENTAGE', label: 'Phần trăm (%)' },
              ]}
            />
            <div className="flex flex-col gap-2">
              <label htmlFor="partner-voucher-value" className="text-label font-bold text-primary">
                {discountType === 'PERCENTAGE' ? 'Phần trăm giảm (%)' : 'Số tiền giảm (VND)'}
              </label>
              <div className="relative">
                <input
                  id="partner-voucher-value"
                  type="number"
                  min={1}
                  max={discountType === 'PERCENTAGE' ? 100 : undefined}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  placeholder={discountType === 'PERCENTAGE' ? 'VD: 10' : 'VD: 20000'}
                  required
                  className="h-11 w-full rounded-md border border-outline bg-surface pr-12 pl-3 font-mono text-body tabular-nums text-primary placeholder:text-secondary"
                />
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-label font-bold text-secondary">
                  {discountType === 'PERCENTAGE' ? '%' : 'đ'}
                </span>
              </div>
            </div>
          </div>

          {discountType === 'PERCENTAGE' ? (
            <Input
              label="Giảm tối đa (VND, tùy chọn)"
              type="number"
              min={1000}
              value={maxDiscountAmt}
              onChange={(e) => setMaxDiscountAmt(e.target.value)}
              placeholder="VD: 50000"
            />
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Đơn tối thiểu (VND)"
              type="number"
              value={minOrderValue}
              onChange={(e) => setMinOrderValue(e.target.value)}
            />
            <Input
              label="Tổng lượt dùng"
              type="number"
              value={totalUsageLimit}
              onChange={(e) => setTotalUsageLimit(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Ngày bắt đầu"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
            />
            <Input
              label="Ngày kết thúc"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              required
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="shop" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Đang tạo...' : 'Tạo voucher'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
        }}
        title="Xóa mã khuyến mãi"
        message={`Xác nhận xóa mã "${deleteTarget?.code ?? ''}"?`}
        confirmText="Xóa"
        isSubmitting={deleteMutation.isPending}
      />
    </div>
  )
}
