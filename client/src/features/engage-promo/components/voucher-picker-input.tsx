'use client'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronDown, Ticket, X } from 'lucide-react'
import { Badge, Button, Skeleton } from '@/components/ui'
import { cn } from '@/lib/cn'
import { formatDateVi, formatTimeShort, formatVnd } from '@/lib/format'
import { listEligibleVouchers } from '../services/voucher.service'
import type { EligibleVoucherOption, VoucherTargetType } from '@/types/promo'

export interface VoucherPickerInputProps {
  id?: string
  label?: string
  ariaLabel?: string
  placeholder?: string
  value: string
  onChange: (code: string) => void
  onSelectVoucher?: (code: string) => void
  actionLabel?: string
  onAction?: () => void
  actionDisabled?: boolean
  isActionPending?: boolean
  appliedCode?: string | null
  accent?: 'booking' | 'shop'
  targetType: VoucherTargetType
  orderAmount?: string
  shopId?: number
  slotStartTime?: string
  slotEndTime?: string
  disabled?: boolean
  helperText?: string
  dropdownPlacement?: 'bottom' | 'top'
}

export function VoucherPickerInput({
  id,
  label,
  ariaLabel,
  placeholder = 'Chọn hoặc nhập mã giảm giá',
  value,
  onChange,
  onSelectVoucher,
  actionLabel,
  onAction,
  actionDisabled = false,
  isActionPending = false,
  appliedCode,
  accent = 'booking',
  targetType,
  orderAmount = '0',
  shopId,
  slotStartTime,
  slotEndTime,
  disabled = false,
  helperText,
  dropdownPlacement = 'bottom',
}: VoucherPickerInputProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const eligibleQuery = useQuery({
    queryKey: [
      'vouchers',
      'eligible',
      targetType,
      orderAmount,
      shopId ?? null,
      slotStartTime ?? null,
      slotEndTime ?? null,
    ],
    queryFn: () =>
      listEligibleVouchers({
        targetType,
        orderAmount,
        shopId,
        slotStartTime,
        slotEndTime,
      }),
    enabled: open && !disabled,
    staleTime: 15_000,
  })

  const filteredItems = useMemo(() => {
    const items = eligibleQuery.data ?? []
    const q = value.trim().toUpperCase()
    if (!q || q === appliedCode?.toUpperCase()) return items
    return items.filter((item) => item.voucher.code.toUpperCase().includes(q))
  }, [eligibleQuery.data, value, appliedCode])

  const eligibleItems = useMemo(
    () => filteredItems.filter((item) => item.eligible),
    [filteredItems],
  )
  const ineligibleItems = useMemo(
    () => filteredItems.filter((item) => !item.eligible),
    [filteredItems],
  )

  const accentTextClass = accent === 'shop' ? 'text-shop' : 'text-booking'
  const accentSoftBgClass =
    accent === 'shop' ? 'bg-shop-soft/60' : 'bg-booking-soft/60'

  const handlePick = (item: EligibleVoucherOption) => {
    if (!item.eligible) return
    const code = item.voucher.code.toUpperCase()
    onChange(code)
    setOpen(false)
    onSelectVoucher?.(code)
  }

  return (
    <div ref={containerRef} className="relative flex flex-col gap-2">
      {label ? (
        <label htmlFor={id} className="text-label font-bold text-primary">
          {label}
        </label>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <input
            id={id}
            type="text"
            role="combobox"
            aria-label={ariaLabel ?? label ?? 'Mã giảm giá'}
            aria-expanded={open}
            aria-controls={listboxId}
            aria-autocomplete="list"
            autoComplete="off"
            disabled={disabled}
            value={value}
            onFocus={() => {
              if (!disabled) setOpen(true)
            }}
            onClick={() => {
              if (!disabled) setOpen(true)
            }}
            onChange={(e) => {
              onChange(e.target.value.toUpperCase())
              if (!open) setOpen(true)
            }}
            placeholder={placeholder}
            className="h-11 w-full rounded-md border border-outline bg-surface pr-16 pl-3 font-mono text-body uppercase text-primary placeholder:font-sans placeholder:normal-case placeholder:text-secondary disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-60"
          />

          <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
            {value && !disabled ? (
              <button
                type="button"
                aria-label="Xóa mã giảm giá"
                onClick={() => {
                  onChange('')
                  setOpen(true)
                }}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-secondary hover:bg-surface-muted hover:text-primary"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            ) : null}
            <button
              type="button"
              aria-label={open ? 'Đóng danh sách voucher' : 'Mở danh sách voucher'}
              disabled={disabled}
              onClick={() => setOpen((prev) => !prev)}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-secondary hover:bg-surface-muted hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ChevronDown
                className={cn(
                  'h-4 w-4 transition-transform',
                  open ? 'rotate-180' : '',
                )}
                strokeWidth={2}
              />
            </button>
          </div>
        </div>

        {actionLabel && onAction ? (
          <Button
            type="button"
            variant="secondary"
            disabled={disabled || actionDisabled || isActionPending}
            onClick={onAction}
            leftIcon={<Ticket className="h-4 w-4" strokeWidth={1.75} />}
          >
            {isActionPending ? 'Đang kiểm tra...' : actionLabel}
          </Button>
        ) : null}
      </div>

      {helperText ? (
        <p className="text-micro text-secondary">{helperText}</p>
      ) : null}

      {open ? (
        <div
          id={listboxId}
          role="listbox"
          className={cn(
            'absolute right-0 left-0 z-40 flex max-h-72 flex-col overflow-y-auto overscroll-contain rounded-lg border border-surface-muted bg-surface p-2 shadow-xl [scrollbar-width:thin]',
            dropdownPlacement === 'top' ? 'bottom-full mb-1' : 'top-full mt-1',
          )}
        >
          {eligibleQuery.isLoading ? (
            <div className="flex flex-col gap-2 p-1">
              <Skeleton className="h-14 w-full" rounded="md" />
              <Skeleton className="h-14 w-full" rounded="md" />
            </div>
          ) : eligibleQuery.isError ? (
            <p className="p-3 text-center text-micro text-secondary">
              Không tải được danh sách mã. Bạn vẫn có thể nhập mã thủ công.
            </p>
          ) : filteredItems.length === 0 ? (
            <p className="p-3 text-center text-micro text-secondary">
              Chưa có voucher khả dụng cho giao dịch này.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {eligibleItems.length > 0 ? (
                <>
                  <p className="px-2 pt-1 text-[12px] font-bold uppercase tracking-wide text-secondary">
                    Có thể áp dụng ({eligibleItems.length})
                  </p>
                  {eligibleItems.map((item) => {
                    const v = item.voucher
                    const isSelected =
                      appliedCode?.toUpperCase() === v.code.toUpperCase() ||
                      value.trim().toUpperCase() === v.code.toUpperCase()
                    const discountText =
                      v.discountType === 'PERCENTAGE'
                        ? `Giảm ${v.discountValue}%${v.maxDiscountAmt ? ` (tối đa ${formatVnd(v.maxDiscountAmt)})` : ''}`
                        : `Giảm ${formatVnd(v.discountValue)}`

                    return (
                      <button
                        key={v.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => handlePick(item)}
                        className={cn(
                          'flex w-full cursor-pointer items-start justify-between gap-2 rounded-md p-2.5 text-left hover:bg-surface-subtle',
                          isSelected ? accentSoftBgClass : '',
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                'font-mono text-label font-bold',
                                accentTextClass,
                              )}
                            >
                              {v.code}
                            </span>
                            {item.isPersonal ? (
                              <Badge variant="success">Của bạn</Badge>
                            ) : v.shopId !== null ? (
                              <Badge variant="shop">Shop</Badge>
                            ) : v.voucherCategory === 'OFF_PEAK' ? (
                              <Badge variant="success">Giờ thấp điểm</Badge>
                            ) : v.voucherCategory === 'MATCH_INVITE' ? (
                              <Badge variant="neutral">Chia kèo</Badge>
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-micro font-bold text-primary">
                            {discountText}
                          </p>
                          <p className="text-[12px] text-secondary">
                            Đơn từ {formatVnd(v.minOrderValue)}
                            {v.applicableStartTime && v.applicableEndTime
                              ? ` • ${formatTimeShort(v.applicableStartTime)}–${formatTimeShort(v.applicableEndTime)}`
                              : ''}
                            {` • HSD ${formatDateVi(v.endDate)}`}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-1">
                          {BigInt(item.estimatedDiscount || '0') > BigInt(0) ? (
                            <span
                              className={cn(
                                'font-mono text-micro font-bold tabular-nums',
                                accentTextClass,
                              )}
                            >
                              -{formatVnd(item.estimatedDiscount)}
                            </span>
                          ) : null}
                          {isSelected ? (
                            <Check
                              className={cn('h-4 w-4', accentTextClass)}
                              strokeWidth={2.5}
                            />
                          ) : null}
                        </div>
                      </button>
                    )
                  })}
                </>
              ) : null}

              {ineligibleItems.length > 0 ? (
                <>
                  <p className="px-2 pt-2 text-[12px] font-bold uppercase tracking-wide text-secondary">
                    Chưa đủ điều kiện ({ineligibleItems.length})
                  </p>
                  {ineligibleItems.map((item) => {
                    const v = item.voucher
                    const discountText =
                      v.discountType === 'PERCENTAGE'
                        ? `Giảm ${v.discountValue}%`
                        : `Giảm ${formatVnd(v.discountValue)}`
                    return (
                      <div
                        key={v.id}
                        aria-disabled="true"
                        className="flex items-start justify-between gap-2 rounded-md bg-surface-subtle/60 p-2.5 opacity-60"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-mono text-label font-bold text-primary">
                            {v.code}
                          </span>
                          <p className="text-micro text-secondary">
                            {discountText} • HSD {formatDateVi(v.endDate)}
                          </p>
                          {item.ineligibleReason ? (
                            <p className="mt-0.5 text-[12px] font-bold text-error">
                              {item.ineligibleReason}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    )
                  })}
                </>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
