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
import { useDebounce } from '@/hooks/use-debounce'
import { ApiClientError, getApiErrorMessage } from '@/lib/api'
import {
  formatDateVi,
  formatTimeShort,
  formatVnd,
  getVietnamTodayIso,
} from '@/lib/format'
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

const CATEGORY_LABELS: Record<VoucherCategory, string> = {
  GENERAL: 'Toàn sàn',
  OFF_PEAK: 'Giờ thấp điểm',
  NEW_USER: 'Thành viên mới',
  MATCH_INVITE: 'Chia kèo',
  REFERRAL_REWARD: 'Thưởng giới thiệu',
  SHOP_ONLY: 'Riêng Shop',
}

const APPLIES_TO_LABELS: Record<VoucherAppliesTo, string> = {
  BOOKING: 'Đặt sân',
  ORDER: 'Đơn hàng',
  BOTH: 'Đặt sân & Đơn hàng',
}

interface VoucherManagementViewProps {
  mode: 'admin' | 'partner'
}

export function VoucherManagementView({ mode }: VoucherManagementViewProps) {
  const isAdmin = mode === 'admin'
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [categoryFilter, setCategoryFilter] = useState<VoucherCategory | ''>('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<VoucherItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<VoucherItem | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const [code, setCode] = useState('')
  const [voucherCategory, setVoucherCategory] = useState<VoucherCategory>(
    isAdmin ? 'OFF_PEAK' : 'SHOP_ONLY',
  )
  const [appliesTo, setAppliesTo] = useState<VoucherAppliesTo>(
    isAdmin ? 'BOOKING' : 'ORDER',
  )
  const [discountType, setDiscountType] = useState<DiscountType>('PERCENTAGE')
  const [discountValue, setDiscountValue] = useState(isAdmin ? '20' : '20000')
  const [maxDiscountAmt, setMaxDiscountAmt] = useState('50000')
  const [minOrderValue, setMinOrderValue] = useState('100000')
  const [applicableStartTime, setApplicableStartTime] = useState(
    isAdmin ? '06:00' : '',
  )
  const [applicableEndTime, setApplicableEndTime] = useState(
    isAdmin ? '11:00' : '',
  )
  const [totalUsageLimit, setTotalUsageLimit] = useState(isAdmin ? '200' : '50')
  const [userUsageLimit, setUserUsageLimit] = useState('1')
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
  const queryKey = isAdmin
    ? (['admin', 'vouchers', page, debouncedSearch, categoryFilter] as const)
    : (['partner', 'vouchers', shop?.id, page] as const)

  const vouchersQuery = useQuery({
    queryKey,
    queryFn: () =>
      listPublicVouchers({
        page,
        limit: 15,
        ...(isAdmin
          ? {
              search: debouncedSearch || undefined,
              voucherCategory: categoryFilter || undefined,
            }
          : { shopId: shop!.id }),
        includeAll: true,
      }),
    enabled: isAdmin || Boolean(shop?.id),
  })

  const resetForm = () => {
    setEditing(null)
    setCode('')
    setFormError(null)
    setVoucherCategory(isAdmin ? 'OFF_PEAK' : 'SHOP_ONLY')
    setAppliesTo(isAdmin ? 'BOOKING' : 'ORDER')
    setDiscountType(isAdmin ? 'PERCENTAGE' : 'FIXED_AMOUNT')
    setDiscountValue(isAdmin ? '20' : '20000')
    setMaxDiscountAmt('50000')
    setMinOrderValue('100000')
    setApplicableStartTime(isAdmin ? '06:00' : '')
    setApplicableEndTime(isAdmin ? '11:00' : '')
    setTotalUsageLimit(isAdmin ? '200' : '50')
    setUserUsageLimit('1')
    setStartDate(getVietnamTodayIso())
    setEndDate(getVietnamTodayIso(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)))
  }

  const openEdit = (v: VoucherItem) => {
    setEditing(v)
    setFormError(null)
    setCode(v.code)
    setVoucherCategory(v.voucherCategory)
    setAppliesTo(v.appliesTo)
    setDiscountType(v.discountType)
    setDiscountValue(v.discountValue)
    setMaxDiscountAmt(v.maxDiscountAmt ?? '')
    setMinOrderValue(v.minOrderValue)
    setApplicableStartTime(v.applicableStartTime ? formatTimeShort(v.applicableStartTime) : '')
    setApplicableEndTime(v.applicableEndTime ? formatTimeShort(v.applicableEndTime) : '')
    setTotalUsageLimit(String(v.totalUsageLimit))
    setUserUsageLimit(String(v.userUsageLimit))
    setStartDate(getVietnamTodayIso(new Date(v.startDate)))
    setEndDate(getVietnamTodayIso(new Date(v.endDate)))
    setModalOpen(true)
  }

  const createMutation = useMutation({
    mutationFn: () => {
      const hasStart = Boolean(applicableStartTime)
      const hasEnd = Boolean(applicableEndTime)
      if (isAdmin && voucherCategory === 'OFF_PEAK' && (!hasStart || !hasEnd)) {
        throw new Error(
          'Voucher giờ thấp điểm (OFF_PEAK) bắt buộc nhập khung giờ bắt đầu và kết thúc.',
        )
      }
      if (hasStart !== hasEnd) {
        throw new Error(
          'Phải nhập đồng thời cả giờ bắt đầu và giờ kết thúc áp dụng (hoặc để trống cả hai).',
        )
      }
      if (hasStart && hasEnd && applicableEndTime <= applicableStartTime) {
        throw new Error('Giờ kết thúc áp dụng phải sau giờ bắt đầu.')
      }
      if (
        isAdmin &&
        voucherCategory === 'MATCH_INVITE' &&
        appliesTo === 'ORDER'
      ) {
        throw new Error(
          'Voucher chia kèo (MATCH_INVITE) chỉ áp dụng cho đặt sân hoặc cả hai.',
        )
      }

      const commonPayload = {
        voucherCategory: isAdmin ? voucherCategory : 'SHOP_ONLY' as const,
        appliesTo: isAdmin ? appliesTo : 'ORDER' as const,
        discountType,
        discountValue: discountValue.trim(),
        maxDiscountAmt:
          discountType === 'PERCENTAGE' && maxDiscountAmt.trim()
            ? maxDiscountAmt.trim()
            : null,
        minOrderValue: minOrderValue.trim() || '0',
        applicableStartTime: hasStart ? applicableStartTime : null,
        applicableEndTime: hasEnd ? applicableEndTime : null,
        totalUsageLimit: Number(totalUsageLimit) || (isAdmin ? 200 : 50),
        userUsageLimit: Math.max(1, Number(userUsageLimit) || 1),
        startDate: new Date(`${startDate}T00:00:00+07:00`).toISOString(),
        endDate: new Date(`${endDate}T23:59:59+07:00`).toISOString(),
      }
      if (editing) {
        return updateVoucher(editing.id, commonPayload)
      }
      return createVoucher({
        ...(isAdmin ? {} : { shopId: shop!.id }),
        code: code.trim().toUpperCase(),
        ...commonPayload,
        isActive: true,
      })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [isAdmin ? 'admin' : 'partner', 'vouchers'],
      })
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
      const msg =
        err instanceof Error && !(err instanceof ApiClientError)
          ? err.message
          : getApiErrorMessage(
              err,
              editing ? 'Không thể cập nhật voucher' : 'Không thể tạo voucher',
            )
      setFormError(msg)
    },
  })

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      updateVoucher(id, { isActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [isAdmin ? 'admin' : 'partner', 'vouchers'],
      })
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
      void queryClient.invalidateQueries({
        queryKey: [isAdmin ? 'admin' : 'partner', 'vouchers'],
      })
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
  const isShopSuspended = !isAdmin && shop?.status === 'SUSPENDED'
  const isEditingShopVoucher = Boolean(editing && editing.shopId !== null)

  return (
    <div className="flex flex-col gap-6">
      {isShopSuspended ? (
        <div className="rounded-lg bg-error-soft p-4 text-micro font-bold text-error">
          Gian hàng của bạn đang bị tạm ngưng. Bạn không thể tạo, sửa, bật/tắt hoặc xóa voucher cho tới khi được Quản trị viên mở lại.
        </div>
      ) : null}

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary">
              {isAdmin
                ? 'Quản lý Voucher toàn sàn & Giờ thấp điểm'
                : `Mã giảm giá Shop (${shop?.name ?? ''})`}
            </h1>
            <p className="mt-1 text-micro text-secondary">
              {isAdmin
                ? 'Phát hành ưu đãi giờ vàng thấp điểm, thành viên mới, chia kèo và toàn sàn.'
                : 'Tạo mã giảm giá (hoặc Flash Sale theo khung giờ) cho cửa hàng của bạn.'}
            </p>
          </div>
          <Button
            variant={accentVariant}
            disabled={isShopSuspended}
            onClick={() => {
              resetForm()
              setModalOpen(true)
            }}
            leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
          >
            {isAdmin ? 'Tạo voucher toàn sàn' : 'Tạo mã khuyến mãi'}
          </Button>
        </div>

        {isAdmin ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
            <input
              type="text"
              aria-label="Tìm theo mã voucher"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Tìm theo mã voucher..."
              className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
            />
            <select
              aria-label="Lọc theo nhóm khuyến mãi"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value as VoucherCategory | '')
                setPage(1)
              }}
              className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
            >
              <option value="">Tất cả nhóm khuyến mãi</option>
              {(Object.keys(CATEGORY_LABELS) as VoucherCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>
        ) : null}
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
            <Button
              variant={accentVariant}
              disabled={isShopSuspended}
              onClick={() => setModalOpen(true)}
            >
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
                <TableHeaderCell>Loại / Khung giờ</TableHeaderCell>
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
                  <TableCell className="font-mono font-bold text-primary">
                    {v.code}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <Badge
                        variant={
                          v.voucherCategory === 'OFF_PEAK' ? 'success' : 'neutral'
                        }
                      >
                        {CATEGORY_LABELS[v.voucherCategory]}
                      </Badge>
                      {isAdmin && v.shop ? (
                        <span className="text-micro text-secondary">
                          {v.shop.name}
                        </span>
                      ) : null}
                      {v.applicableStartTime && v.applicableEndTime ? (
                        <span className="font-mono text-micro tabular-nums text-secondary">
                          {formatTimeShort(v.applicableStartTime)} -{' '}
                          {formatTimeShort(v.applicableEndTime)}
                        </span>
                      ) : null}
                    </div>
                  </TableCell>
                  {isAdmin ? <TableCell>{APPLIES_TO_LABELS[v.appliesTo]}</TableCell> : null}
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
                        disabled={isShopSuspended}
                        onClick={() => openEdit(v)}
                        leftIcon={<Pencil className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Sửa
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={isShopSuspended || toggleActiveMutation.isPending}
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
                          disabled={isShopSuspended}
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
            <div className="mt-4">
              <Pagination
                page={meta.page}
                totalPages={meta.totalPages}
                onPageChange={setPage}
              />
            </div>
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
            setFormError(null)
            createMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <Input
            label="Mã voucher"
            value={code}
            disabled={Boolean(editing)}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Ví dụ: GIOVANG25"
            required
          />

          {isAdmin ? (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Nhóm khuyến mãi"
                  value={isEditingShopVoucher ? 'SHOP_ONLY' : voucherCategory}
                  disabled={isEditingShopVoucher}
                  onChange={(e) => {
                    const next = e.target.value as VoucherCategory
                    setVoucherCategory(next)
                    if (next === 'OFF_PEAK') {
                      setAppliesTo('BOOKING')
                      if (!applicableStartTime) setApplicableStartTime('06:00')
                      if (!applicableEndTime) setApplicableEndTime('11:00')
                    } else {
                      if (voucherCategory === 'OFF_PEAK') {
                        setApplicableStartTime('')
                        setApplicableEndTime('')
                      }
                      if (next === 'MATCH_INVITE' && appliesTo === 'ORDER') {
                        setAppliesTo('BOOKING')
                      }
                    }
                  }}
                  options={[
                    { value: 'OFF_PEAK', label: 'Ưu đãi giờ thấp điểm (OFF_PEAK)' },
                    { value: 'GENERAL', label: 'Toàn sàn (GENERAL)' },
                    { value: 'NEW_USER', label: 'Thành viên mới (NEW_USER)' },
                    { value: 'MATCH_INVITE', label: 'Ghép đội chia tiền (MATCH_INVITE)' },
                    ...(isEditingShopVoucher
                      ? [{ value: 'SHOP_ONLY', label: 'Riêng Shop (SHOP_ONLY)' }]
                      : []),
                  ]}
                />
                <Select
                  label="Phạm vi áp dụng"
                  value={isEditingShopVoucher ? 'ORDER' : appliesTo}
                  disabled={isEditingShopVoucher}
                  onChange={(e) => setAppliesTo(e.target.value as VoucherAppliesTo)}
                  options={[
                    { value: 'BOOKING', label: 'Chỉ đặt sân' },
                    { value: 'BOTH', label: 'Đặt sân & Đơn hàng' },
                    ...(voucherCategory === 'MATCH_INVITE' && !isEditingShopVoucher
                      ? []
                      : [{ value: 'ORDER', label: 'Chỉ đơn hàng' }]),
                  ]}
                />
              </div>
              {isEditingShopVoucher ? (
                <p className="text-micro text-secondary">
                  Voucher gắn với cửa hàng chỉ áp dụng cho đơn hàng (ORDER).
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Loại giảm giá"
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as DiscountType)}
              options={[
                { value: 'PERCENTAGE', label: 'Giảm theo phần trăm (%)' },
                { value: 'FIXED_AMOUNT', label: 'Giảm số tiền cố định (VND)' },
              ]}
            />
            <Input
              label={
                discountType === 'PERCENTAGE'
                  ? 'Phần trăm giảm (%)'
                  : 'Số tiền giảm (VND)'
              }
              type="number"
              min={1}
              max={discountType === 'PERCENTAGE' ? 100 : undefined}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
            <Input
              label="Tổng lượt dùng"
              type="number"
              min={1}
              value={totalUsageLimit}
              onChange={(e) => setTotalUsageLimit(e.target.value)}
              required
            />
            <Input
              label="Lượt / người"
              type="number"
              min={1}
              value={userUsageLimit}
              onChange={(e) => setUserUsageLimit(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label={
                isAdmin && voucherCategory === 'OFF_PEAK'
                  ? 'Giờ bắt đầu (bắt buộc)'
                  : 'Giờ bắt đầu Flash Sale (tùy chọn)'
              }
              type="time"
              value={applicableStartTime}
              onChange={(e) => setApplicableStartTime(e.target.value)}
              required={isAdmin && voucherCategory === 'OFF_PEAK'}
            />
            <Input
              label={
                isAdmin && voucherCategory === 'OFF_PEAK'
                  ? 'Giờ kết thúc (bắt buộc)'
                  : 'Giờ kết thúc Flash Sale (tùy chọn)'
              }
              type="time"
              value={applicableEndTime}
              onChange={(e) => setApplicableEndTime(e.target.value)}
              required={isAdmin && voucherCategory === 'OFF_PEAK'}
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

          {formError ? (
            <p className="text-micro font-bold text-error">{formError}</p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant={accentVariant}
              disabled={createMutation.isPending}
            >
              {createMutation.isPending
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
