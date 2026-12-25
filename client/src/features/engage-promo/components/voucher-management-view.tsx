'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import {
  Badge,
  Button,
  ConfirmDialog,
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
import type {
  DiscountType,
  VoucherAppliesTo,
  VoucherCategory,
  VoucherItem,
} from '@/types/promo'

interface VoucherManagementViewProps {
  mode: 'admin' | 'partner'
}

const VOUCHER_CATEGORY_LABELS: Record<VoucherCategory, string> = {
  GENERAL: 'Chung',
  NEW_USER: 'Người dùng mới',
  MATCH_INVITE: 'Mời ghép đội',
  OFF_PEAK: 'Khung giờ thấp điểm',
  REFERRAL_REWARD: 'Thưởng giới thiệu',
  SHOP_ONLY: 'Riêng Shop',
}

function toVnDateInput(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return getVietnamTodayIso()
  return getVietnamTodayIso(date)
}

function toTimeInput(raw: string | null): string {
  if (!raw) return ''
  const match = raw.match(/(\d{2}:\d{2})/)
  return match ? match[1] : ''
}

export function VoucherManagementView({ mode }: VoucherManagementViewProps) {
  const isAdmin = mode === 'admin'
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState<'' | 'true' | 'false'>('')
  const [page, setPage] = useState(1)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<VoucherItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<VoucherItem | null>(null)

  const [code, setCode] = useState('')
  const [voucherCategory, setVoucherCategory] = useState<VoucherCategory>(
    isAdmin ? 'GENERAL' : 'SHOP_ONLY',
  )
  const [appliesTo, setAppliesTo] = useState<VoucherAppliesTo>(isAdmin ? 'BOTH' : 'ORDER')
  const [discountType, setDiscountType] = useState<DiscountType>('FIXED_AMOUNT')
  const [discountValue, setDiscountValue] = useState(isAdmin ? '30000' : '20000')
  const [maxDiscountAmt, setMaxDiscountAmt] = useState('')
  const [minOrderValue, setMinOrderValue] = useState('100000')
  const [applicableStartTime, setApplicableStartTime] = useState('')
  const [applicableEndTime, setApplicableEndTime] = useState('')
  const [totalUsageLimit, setTotalUsageLimit] = useState(isAdmin ? '200' : '50')
  const [userUsageLimit, setUserUsageLimit] = useState('1')
  const [startDate, setStartDate] = useState(() => getVietnamTodayIso())
  const [endDate, setEndDate] = useState(() =>
    getVietnamTodayIso(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
  )
  const [isActive, setIsActive] = useState(true)

  const resetForm = () => {
    setEditing(null)
    setCode('')
    setVoucherCategory(isAdmin ? 'GENERAL' : 'SHOP_ONLY')
    setAppliesTo(isAdmin ? 'BOTH' : 'ORDER')
    setDiscountType('FIXED_AMOUNT')
    setDiscountValue(isAdmin ? '30000' : '20000')
    setMaxDiscountAmt('')
    setMinOrderValue('100000')
    setApplicableStartTime('')
    setApplicableEndTime('')
    setTotalUsageLimit(isAdmin ? '200' : '50')
    setUserUsageLimit('1')
    setStartDate(getVietnamTodayIso())
    setEndDate(getVietnamTodayIso(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)))
    setIsActive(true)
  }

  const openCreate = () => {
    resetForm()
    setModalOpen(true)
  }

  const openEdit = (v: VoucherItem) => {
    setEditing(v)
    setCode(v.code)
    setVoucherCategory(v.voucherCategory)
    setAppliesTo(v.appliesTo)
    setDiscountType(v.discountType)
    setDiscountValue(v.discountValue)
    setMaxDiscountAmt(v.maxDiscountAmt ?? '')
    setMinOrderValue(v.minOrderValue)
    setApplicableStartTime(toTimeInput(v.applicableStartTime))
    setApplicableEndTime(toTimeInput(v.applicableEndTime))
    setTotalUsageLimit(String(v.totalUsageLimit))
    setUserUsageLimit(String(v.userUsageLimit))
    setStartDate(toVnDateInput(v.startDate))
    setEndDate(toVnDateInput(v.endDate))
    setIsActive(v.isActive)
    setModalOpen(true)
  }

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
  const queryKey = isAdmin
    ? (['admin', 'vouchers', search, activeFilter, page] as const)
    : (['partner', 'vouchers', shop?.id, search, activeFilter, page] as const)

  const vouchersQuery = useQuery({
    queryKey,
    queryFn: () =>
      listPublicVouchers({
        ...(isAdmin ? {} : { shopId: shop!.id }),
        includeAll: true,
        search: search.trim() || undefined,
        isActive: activeFilter === '' ? undefined : activeFilter === 'true',
        page,
        limit: 20,
      }),
    enabled: isAdmin || Boolean(shop?.id),
  })

  const saveMutation = useMutation({
    mutationFn: () => {
      const commonPayload = {
        voucherCategory: isAdmin ? voucherCategory : ('SHOP_ONLY' as const),
        appliesTo: isAdmin ? appliesTo : ('ORDER' as const),
        discountType,
        discountValue: discountValue.trim(),
        maxDiscountAmt:
          discountType === 'PERCENTAGE' && maxDiscountAmt.trim()
            ? maxDiscountAmt.trim()
            : null,
        minOrderValue: minOrderValue.trim() || '0',
        applicableStartTime:
          voucherCategory === 'OFF_PEAK' && applicableStartTime.trim()
            ? applicableStartTime.trim()
            : null,
        applicableEndTime:
          voucherCategory === 'OFF_PEAK' && applicableEndTime.trim()
            ? applicableEndTime.trim()
            : null,
        totalUsageLimit: Number(totalUsageLimit) || (isAdmin ? 200 : 50),
        userUsageLimit: Math.max(1, Number(userUsageLimit) || 1),
        startDate: new Date(`${startDate}T00:00:00+07:00`).toISOString(),
        endDate: new Date(`${endDate}T23:59:59+07:00`).toISOString(),
        isActive,
      }
      if (editing) {
        return updateVoucher(editing.id, commonPayload)
      }
      return createVoucher({
        ...(isAdmin ? {} : { shopId: shop!.id }),
        code: code.trim().toUpperCase(),
        ...commonPayload,
      })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [isAdmin ? 'admin' : 'partner', 'vouchers'] })
      setModalOpen(false)
      resetForm()
      showToast(
        editing
          ? 'Đã cập nhật voucher'
          : isAdmin
            ? 'Đã tạo voucher toàn sàn'
            : 'Đã tạo mã khuyến mãi mới',
        'success',
      )
    },
    onError: (err) => {
      showToast(
        getApiErrorMessage(err, editing ? 'Không thể cập nhật voucher' : 'Không thể tạo voucher'),
        'error',
      )
    },
  })

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive: nextActive }: { id: number; isActive: boolean }) =>
      updateVoucher(id, { isActive: nextActive }),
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
  const meta = vouchersQuery.data?.meta
  const accentVariant = isAdmin ? 'booking' : 'shop'

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary md:text-h1">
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
            onClick={openCreate}
            leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
          >
            {isAdmin ? 'Tạo voucher toàn sàn' : 'Tạo mã khuyến mãi'}
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-lg">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm theo mã voucher..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />
          <select
            aria-label="Lọc trạng thái voucher"
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value as '' | 'true' | 'false')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="true">Đang hoạt động</option>
            <option value="false">Tạm ngưng</option>
          </select>
        </div>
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
          description="Không có mã giảm giá khớp bộ lọc hiện tại."
          action={
            <Button variant={accentVariant} onClick={openCreate}>
              Tạo voucher
            </Button>
          }
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã & Loại</TableHeaderCell>
                {isAdmin ? <TableHeaderCell>Phạm vi</TableHeaderCell> : null}
                <TableHeaderCell>Mức giảm</TableHeaderCell>
                <TableHeaderCell>Đơn tối thiểu</TableHeaderCell>
                <TableHeaderCell>Lượt dùng</TableHeaderCell>
                <TableHeaderCell>Hiệu lực</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {vouchers.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>
                    <p className="font-mono font-bold text-primary">{v.code}</p>
                    <p className="text-micro text-secondary">
                      {VOUCHER_CATEGORY_LABELS[v.voucherCategory]}
                    </p>
                  </TableCell>
                  {isAdmin ? <TableCell>{v.appliesTo}</TableCell> : null}
                  <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-shop">
                    <p>
                      {v.discountType === 'PERCENTAGE'
                        ? `${v.discountValue}%`
                        : formatVnd(v.discountValue)}
                    </p>
                    {v.maxDiscountAmt ? (
                      <p className="text-micro font-normal text-secondary">
                        Tối đa {formatVnd(v.maxDiscountAmt)}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums">
                    {formatVnd(v.minOrderValue)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums">
                    <p>
                      {v.usedCount}/{v.totalUsageLimit}
                    </p>
                    <p className="text-micro text-secondary">{v.userUsageLimit}/người</p>
                  </TableCell>
                  <TableCell className="font-mono text-micro tabular-nums text-secondary">
                    <p>
                      {formatDateVi(v.startDate)} - {formatDateVi(v.endDate)}
                    </p>
                    {v.applicableStartTime && v.applicableEndTime ? (
                      <p>
                        {toTimeInput(v.applicableStartTime)} - {toTimeInput(v.applicableEndTime)}
                      </p>
                    ) : null}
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
                        onClick={() => openEdit(v)}
                        leftIcon={<Pencil className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Sửa
                      </Button>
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

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </section>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false)
          resetForm()
        }}
        title={
          editing
            ? `Chỉnh sửa voucher ${editing.code}`
            : isAdmin
              ? 'Tạo voucher toàn sàn'
              : 'Tạo mã khuyến mãi Shop'
        }
        maxWidthClassName="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            saveMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <Input
            label="Mã voucher"
            value={code}
            disabled={Boolean(editing)}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Ví dụ: DATSAN30K"
            required
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {isAdmin ? (
              <Select
                label="Nhóm voucher"
                value={voucherCategory}
                onChange={(e) => setVoucherCategory(e.target.value as VoucherCategory)}
                options={[
                  { value: 'GENERAL', label: 'Chung' },
                  { value: 'NEW_USER', label: 'Người dùng mới' },
                  { value: 'MATCH_INVITE', label: 'Mời ghép đội' },
                  { value: 'OFF_PEAK', label: 'Khung giờ thấp điểm' },
                  { value: 'REFERRAL_REWARD', label: 'Thưởng giới thiệu' },
                ]}
              />
            ) : null}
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
          </div>

          {voucherCategory === 'OFF_PEAK' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Giờ áp dụng từ"
                type="time"
                value={applicableStartTime}
                onChange={(e) => setApplicableStartTime(e.target.value)}
              />
              <Input
                label="Giờ áp dụng đến"
                type="time"
                value={applicableEndTime}
                onChange={(e) => setApplicableEndTime(e.target.value)}
              />
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Loại giảm giá"
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as DiscountType)}
              options={[
                { value: 'FIXED_AMOUNT', label: 'Giảm số tiền cố định (VND)' },
                { value: 'PERCENTAGE', label: 'Giảm theo phần trăm (%)' },
              ]}
            />
            <Input
              label={discountType === 'PERCENTAGE' ? 'Phần trăm giảm (%)' : 'Số tiền giảm (VND)'}
              type="number"
              min={1}
              max={discountType === 'PERCENTAGE' ? 100 : undefined}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {discountType === 'PERCENTAGE' ? (
              <Input
                label="Giảm tối đa (VND)"
                type="number"
                min={0}
                value={maxDiscountAmt}
                onChange={(e) => setMaxDiscountAmt(e.target.value)}
              />
            ) : null}
            <Input
              label="Đơn tối thiểu (VND)"
              type="number"
              min={0}
              value={minOrderValue}
              onChange={(e) => setMinOrderValue(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Tổng lượt sử dụng"
              type="number"
              min={1}
              value={totalUsageLimit}
              onChange={(e) => setTotalUsageLimit(e.target.value)}
              required
            />
            <Input
              label="Giới hạn mỗi người"
              type="number"
              min={1}
              value={userUsageLimit}
              onChange={(e) => setUserUsageLimit(e.target.value)}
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

          <label className="flex cursor-pointer items-center gap-2 text-micro text-primary">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4"
            />
            <span>Kích hoạt mã ngay</span>
          </label>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setModalOpen(false)
                resetForm()
              }}
            >
              Hủy
            </Button>
            <Button type="submit" variant={accentVariant} disabled={saveMutation.isPending}>
              {saveMutation.isPending
                ? 'Đang lưu...'
                : editing
                  ? 'Lưu thay đổi'
                  : 'Tạo voucher'}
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
