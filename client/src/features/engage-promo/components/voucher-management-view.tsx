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
import { ApiClientError, getApiErrorMessage } from '@/lib/api'
import { formatDateVi, formatVnd, getVietnamTodayIso } from '@/lib/format'
import { getMyShop } from '@/features/marketplace/services/shop.service'
import { useToast } from '@/providers/toast-provider'
import {
  createVoucher,
  deleteVoucher,
  listPublicVouchers,
  updateVoucher,
} from '../services/voucher.service'
import type { DiscountType, VoucherAppliesTo, VoucherItem } from '@/types/promo'

interface VoucherManagementViewProps {
  mode: 'admin' | 'partner'
}

export function VoucherManagementView({ mode }: VoucherManagementViewProps) {
  const isAdmin = mode === 'admin'
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [modalOpen, setModalOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<VoucherItem | null>(null)
  const [code, setCode] = useState('')
  const [appliesTo, setAppliesTo] = useState<VoucherAppliesTo>(isAdmin ? 'BOTH' : 'ORDER')
  const [discountType, setDiscountType] = useState<DiscountType>('FIXED_AMOUNT')
  const [discountValue, setDiscountValue] = useState(isAdmin ? '30000' : '20000')
  const [maxDiscountAmt, setMaxDiscountAmt] = useState('')
  const [minOrderValue, setMinOrderValue] = useState('100000')
  const [totalUsageLimit, setTotalUsageLimit] = useState(isAdmin ? '200' : '50')
  const [startDate, setStartDate] = useState(() => getVietnamTodayIso())
  const [endDate, setEndDate] = useState(() =>
    getVietnamTodayIso(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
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
    enabled: !isAdmin,
  })

  const shop = shopQuery.data
  const queryKey = isAdmin ? (['admin', 'vouchers'] as const) : (['partner', 'vouchers', shop?.id] as const)

  const vouchersQuery = useQuery({
    queryKey,
    queryFn: () =>
      listPublicVouchers({
        ...(isAdmin ? {} : { shopId: shop!.id }),
        includeAll: true,
        limit: 50,
      }),
    enabled: isAdmin || Boolean(shop?.id),
  })

  const createMutation = useMutation({
    mutationFn: () =>
      createVoucher({
        ...(isAdmin ? {} : { shopId: shop!.id }),
        code: code.trim().toUpperCase(),
        voucherCategory: isAdmin ? 'GENERAL' : 'SHOP_ONLY',
        appliesTo: isAdmin ? appliesTo : 'ORDER',
        discountType,
        discountValue: discountValue.trim(),
        maxDiscountAmt:
          discountType === 'PERCENTAGE' && maxDiscountAmt.trim()
            ? maxDiscountAmt.trim()
            : null,
        minOrderValue: minOrderValue.trim() || '0',
        totalUsageLimit: Number(totalUsageLimit) || (isAdmin ? 200 : 50),
        userUsageLimit: 1,
        startDate: new Date(`${startDate}T00:00:00+07:00`).toISOString(),
        endDate: new Date(`${endDate}T23:59:59+07:00`).toISOString(),
        isActive: true,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [isAdmin ? 'admin' : 'partner', 'vouchers'] })
      setModalOpen(false)
      setCode('')
      setMaxDiscountAmt('')
      showToast(isAdmin ? 'Đã tạo voucher toàn sàn' : 'Đã tạo mã khuyến mãi mới', 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể tạo voucher'), 'error')
    },
  })

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      updateVoucher(id, { isActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [isAdmin ? 'admin' : 'partner', 'vouchers'] })
      showToast('Đã cập nhật trạng thái voucher', 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể cập nhật voucher'), 'error')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteVoucher(id),
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: [isAdmin ? 'admin' : 'partner', 'vouchers'] })
      showToast('Đã xóa voucher', 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể xóa voucher'), 'error')
    },
  })

  if (!isAdmin && shopQuery.isLoading) {
    return <Skeleton className="h-64 w-full" rounded="lg" />
  }

  if (!isAdmin && !shop) {
    return (
      <EmptyState
        title="Bạn chưa khởi tạo gian hàng"
        description="Vui lòng tạo gian hàng trước khi phát hành voucher của Shop."
        action={
          <Link href="/partner/shop">
            <Button variant="shop">Tạo gian hàng</Button>
          </Link>
        }
      />
    )
  }

  const vouchers = vouchersQuery.data?.data ?? []
  const accentVariant = isAdmin ? 'booking' : 'shop'

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">
            {isAdmin ? 'Quản lý Voucher toàn sàn' : `Mã giảm giá Shop (${shop?.name ?? ''})`}
          </h1>
          <p className="mt-1 text-micro text-secondary">
            {isAdmin
              ? 'Phát hành và quản lý chương trình khuyến mãi áp dụng toàn hệ thống.'
              : 'Tạo mã giảm giá dành riêng cho đơn hàng mua/thuê tại cửa hàng của bạn.'}
          </p>
        </div>
        <Button
          variant={accentVariant}
          onClick={() => setModalOpen(true)}
          leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
        >
          {isAdmin ? 'Tạo voucher toàn sàn' : 'Tạo mã khuyến mãi'}
        </Button>
      </section>

      {vouchersQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : vouchersQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách voucher"
          description={getApiErrorMessage(vouchersQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant={accentVariant} onClick={() => void vouchersQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : vouchers.length === 0 ? (
        <EmptyState
          title="Chưa có voucher nào"
          description="Hãy tạo mã giảm giá đầu tiên để thu hút khách hàng."
          action={
            <Button variant={accentVariant} onClick={() => setModalOpen(true)}>
              Tạo voucher
            </Button>
          }
        />
      ) : (
        <section className="rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã</TableHeaderCell>
                {isAdmin ? <TableHeaderCell>Phạm vi</TableHeaderCell> : null}
                <TableHeaderCell>Mức giảm</TableHeaderCell>
                <TableHeaderCell>Đơn tối thiểu</TableHeaderCell>
                <TableHeaderCell>Đã dùng</TableHeaderCell>
                <TableHeaderCell>Hiệu lực</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {vouchers.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="font-mono font-bold text-primary">{v.code}</TableCell>
                  {isAdmin ? <TableCell>{v.appliesTo}</TableCell> : null}
                  <TableCell className="font-mono font-bold tabular-nums text-shop">
                    {v.discountType === 'PERCENTAGE'
                      ? `${v.discountValue}%`
                      : formatVnd(v.discountValue)}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">
                    {formatVnd(v.minOrderValue)}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">
                    {v.usedCount}/{v.totalUsageLimit}
                  </TableCell>
                  <TableCell className="font-mono text-micro tabular-nums text-secondary">
                    {formatDateVi(v.startDate)} - {formatDateVi(v.endDate)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={v.isActive ? 'success' : 'neutral'}>
                      {v.isActive ? 'Hoạt động' : 'Tạm ngưng'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        disabled={toggleActiveMutation.isPending}
                        onClick={() =>
                          toggleActiveMutation.mutate({ id: v.id, isActive: !v.isActive })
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={isAdmin ? 'Tạo voucher toàn sàn' : 'Tạo mã khuyến mãi Shop'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <Input
            label="Mã voucher"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Ví dụ: DATSAN30K"
            required
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {isAdmin ? (
              <Select
                label="Phạm vi áp dụng"
                value={appliesTo}
                onChange={(e) => setAppliesTo(e.target.value as VoucherAppliesTo)}
                options={[
                  { value: 'BOTH', label: 'Đặt sân & Đơn hàng' },
                  { value: 'BOOKING', label: 'Chỉ đặt sân' },
                  { value: 'ORDER', label: 'Chỉ đơn hàng' },
                ]}
              />
            ) : null}
            <Select
              label="Loại giảm giá"
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as DiscountType)}
              options={[
                { value: 'FIXED_AMOUNT', label: 'Giảm số tiền cố định (VND)' },
                { value: 'PERCENTAGE', label: 'Giảm theo phần trăm (%)' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label={discountType === 'PERCENTAGE' ? 'Phần trăm giảm (%)' : 'Số tiền giảm (VND)'}
              type="number"
              min={1}
              max={discountType === 'PERCENTAGE' ? 100 : undefined}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              required
            />
            {discountType === 'PERCENTAGE' ? (
              <Input
                label="Giảm tối đa (VND)"
                type="number"
                min={0}
                value={maxDiscountAmt}
                onChange={(e) => setMaxDiscountAmt(e.target.value)}
              />
            ) : (
              <Input
                label="Đơn tối thiểu (VND)"
                type="number"
                min={0}
                value={minOrderValue}
                onChange={(e) => setMinOrderValue(e.target.value)}
              />
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {discountType === 'PERCENTAGE' ? (
              <Input
                label="Đơn tối thiểu (VND)"
                type="number"
                min={0}
                value={minOrderValue}
                onChange={(e) => setMinOrderValue(e.target.value)}
              />
            ) : null}
            <Input
              label="Tổng lượt sử dụng"
              type="number"
              min={1}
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
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              required
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant={accentVariant} disabled={createMutation.isPending}>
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
        title="Xóa voucher"
        message={`Xác nhận xóa mã voucher "${deleteTarget?.code ?? ''}"?`}
        confirmText="Xóa"
        confirmVariant="danger"
        isSubmitting={deleteMutation.isPending}
      />
    </div>
  )
}
