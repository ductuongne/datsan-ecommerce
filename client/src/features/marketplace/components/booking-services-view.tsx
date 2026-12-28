'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { Badge, Button, EmptyState, Input, Skeleton } from '@/components/ui'
import { createIdempotencyKey, getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { getAnalyticsSessionId, getUtmAttribution, trackEvent } from '@/lib/tracking'
import { useSlotHoldCountdown } from '@/features/booking-o2o/hooks/use-slot-hold-countdown'
import { getBookingById, listMyBookings } from '@/features/booking-o2o/services/booking.service'
import { validateVoucher } from '@/features/engage-promo/services/voucher.service'
import { VoucherPickerInput } from '@/features/engage-promo/components/voucher-picker-input'
import { useMe } from '@/features/identity/hooks/use-auth'
import { VietQrPaymentModal } from '@/features/match-payment/components/viet-qr-payment-modal'
import { useToast } from '@/providers/toast-provider'
import { pickupInfoSchema } from '../schemas/shop.schema'
import { createOrder } from '../services/order.service'
import { listVenueProducts } from '../services/venue-product.service'
import type { VoucherValidationData } from '@/types/promo'
import type { OrderDetailItem, OrderItemType, VenueProductItem } from '@/types/shop'

interface SelectedServiceLine {
  venueProduct: VenueProductItem
  itemType: OrderItemType
  quantity: number
  rentalSlots: number
}

function calculateMaxRentalSlots(startTime: string, endTime: string): number {
  const start = new Date(startTime)
  const end = new Date(endTime)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1
  const startMinutes = start.getUTCHours() * 60 + start.getUTCMinutes()
  const endMinutes = end.getUTCHours() * 60 + end.getUTCMinutes()
  const diffMinutes = endMinutes - startMinutes
  if (diffMinutes <= 0) return 1
  return Math.max(1, Math.ceil(diffMinutes / 60))
}

async function resolveBooking(codeOrId: string) {
  if (/^\d+$/.test(codeOrId)) {
    return getBookingById(Number(codeOrId))
  }
  const res = await listMyBookings({ page: 1, limit: 20, search: codeOrId })
  const matched = res.data.find(
    (b) => b.bookingCode.toUpperCase() === codeOrId.toUpperCase(),
  )
  if (!matched) throw new Error('Không tìm thấy lịch đặt sân')
  return getBookingById(matched.id)
}

export function BookingServicesView({ code }: { code: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const { data: me } = useMe()
  const idempotencyKeyRef = useRef<string | null>(null)
  const getSubmissionKey = () => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey()
    }
    return idempotencyKeyRef.current
  }

  const [lines, setLines] = useState<SelectedServiceLine[]>([])
  const [receiverName, setReceiverName] = useState<string | null>(null)
  const [phoneNumber, setPhoneNumber] = useState<string | null>(null)
  const [pickupNote, setPickupNote] = useState('')
  const [voucherCode, setVoucherCode] = useState('')
  const [voucherPreview, setVoucherPreview] = useState<VoucherValidationData | null>(null)
  const [createdOrder, setCreatedOrder] = useState<OrderDetailItem | null>(null)
  const [payCombined, setPayCombined] = useState(false)
  const [payOpen, setPayOpen] = useState(false)

  const bookingQuery = useQuery({
    queryKey: ['booking', 'detail', code],
    queryFn: () => resolveBooking(code),
  })

  const booking = bookingQuery.data
  const venueId = booking?.court?.venueId
  const holdCountdown = useSlotHoldCountdown(
    booking?.status === 'PENDING_HOLD' ? booking.holdExpiresAt : null,
    undefined,
    booking?.id ? { bookingId: booking.id } : undefined,
  )
  const isHoldExpired =
    booking?.status === 'PENDING_HOLD' &&
    Boolean(booking.holdExpiresAt) &&
    holdCountdown.isExpired

  const venueProductsQuery = useQuery({
    queryKey: ['marketplace', 'venue-products', venueId],
    queryFn: () => listVenueProducts(venueId!),
    enabled: Boolean(venueId),
  })

  const activeShopId = lines[0]?.venueProduct.product?.shopId ?? null

  const addLine = (vp: VenueProductItem, itemType: OrderItemType) => {
    const productShopId = vp.product?.shopId
    if (!productShopId) return
    if (activeShopId && activeShopId !== productShopId) {
      showToast('Mỗi đơn tại sân chỉ gồm sản phẩm của cùng 1 Shop', 'error')
      return
    }
    const maxStock =
      itemType === 'RENTAL' ? vp.rentalStockQty : vp.venueStockQty
    const idx = lines.findIndex(
      (l) => l.venueProduct.id === vp.id && l.itemType === itemType,
    )
    const currentQty = idx >= 0 ? lines[idx].quantity : 0
    if (currentQty + 1 > maxStock) {
      showToast(`Chỉ còn tối đa ${maxStock} sản phẩm`, 'error')
      return
    }
    if (lines.length === 0) {
      void trackEvent({
        eventType: 'ADD_TO_CART',
        pageUrl: `/tai-khoan/bookings/${code}/dich-vu`,
        targetEntityType: 'Product',
        targetEntityId: vp.productId,
        searchDistrict: booking?.district,
      })
    }
    idempotencyKeyRef.current = null
    setVoucherPreview(null)
    if (idx >= 0) {
      const next = [...lines]
      next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 }
      setLines(next)
      return
    }
    setLines([...lines, { venueProduct: vp, itemType, quantity: 1, rentalSlots: 1 }])
  }

  const createOrderMutation = useMutation({
    mutationFn: (payload: Parameters<typeof createOrder>[0]) =>
      createOrder(payload, getSubmissionKey()),
    onSuccess: (order) => {
      idempotencyKeyRef.current = null
      setCreatedOrder(order)
      const canCombine =
        booking?.status === 'PENDING_HOLD' &&
        booking.paymentMode === 'FULL_PAYMENT' &&
        !isHoldExpired
      setPayCombined(Boolean(canCombine))
      setPayOpen(true)
      showToast(`Đã tạo đơn tại sân ${order.orderCode}`, 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể tạo đơn tại sân'), 'error')
    },
  })

  const validateVoucherMutation = useMutation({
    mutationFn: ({ code, orderAmount }: { code: string; orderAmount: string }) =>
      validateVoucher({
        code: code.trim().toUpperCase(),
        targetType: 'ORDER',
        orderAmount,
        shopId: activeShopId!,
      }),
    onSuccess: (data) => {
      setVoucherPreview(data)
      showToast(`Áp dụng mã ${data.code} thành công`, 'success')
    },
    onError: (err) => {
      setVoucherPreview(null)
      showToast(getApiErrorMessage(err, 'Mã voucher không hợp lệ'), 'error')
    },
  })

  if (bookingQuery.isLoading) {
    return <Skeleton className="h-96 w-full" rounded="lg" />
  }

  if (bookingQuery.isError || !booking || !venueId) {
    return (
      <EmptyState
        title="Không thể tải thông tin lịch đặt sân"
        description="Vui lòng quay lại trang chi tiết lịch đặt."
        action={
          <Link href={`/tai-khoan/bookings/${code}`}>
            <Button variant="booking">Quay lại lịch đặt</Button>
          </Link>
        }
      />
    )
  }

  const isUnconfirmedSplitMatch =
    booking.paymentMode === 'SPLIT_MATCH' && booking.status === 'PENDING_HOLD'
  const bookingLockedForService =
    booking.status === 'CANCELLED' ||
    booking.status === 'COMPLETED' ||
    isHoldExpired ||
    isUnconfirmedSplitMatch

  if (bookingLockedForService) {
    return (
      <EmptyState
        title="Không thể đặt thêm dịch vụ cho lịch này"
        description={
          booking.status === 'CANCELLED'
            ? 'Lịch đặt sân đã bị hủy.'
            : booking.status === 'COMPLETED'
              ? 'Lịch đặt sân đã hoàn thành.'
              : isUnconfirmedSplitMatch
                ? 'Lịch đặt sân ghép đội cần hoàn tất thanh toán chia tiền và xác nhận sân trước khi đặt thêm dịch vụ.'
                : 'Thời gian giữ chỗ đã hết hạn.'
        }
        action={
          <Link href={`/tai-khoan/bookings/${booking.bookingCode}`}>
            <Button variant="booking">Quay lại chi tiết lịch đặt</Button>
          </Link>
        }
      />
    )
  }

  const venueProducts = venueProductsQuery.data ?? []
  const resolvedName = receiverName ?? me?.fullName ?? ''
  const resolvedPhone = phoneNumber ?? me?.phoneNumber ?? ''
  const canRentForBooking =
    booking.status === 'CONFIRMED' || booking.status === 'CHECKED_IN'
  const maxRentalSlots = calculateMaxRentalSlots(booking.startTime, booking.endTime)

  const updateLineQuantity = (index: number, delta: number) => {
    const target = lines[index]
    if (!target) return
    const maxStock =
      target.itemType === 'RENTAL'
        ? target.venueProduct.rentalStockQty
        : target.venueProduct.venueStockQty
    const nextQty = target.quantity + delta
    if (nextQty <= 0) {
      idempotencyKeyRef.current = null
      setVoucherPreview(null)
      setLines(lines.filter((_, i) => i !== index))
      return
    }
    if (nextQty > maxStock) {
      showToast(`Chỉ còn tối đa ${maxStock} sản phẩm`, 'error')
      return
    }
    idempotencyKeyRef.current = null
    setVoucherPreview(null)
    const next = [...lines]
    next[index] = { ...target, quantity: nextQty }
    setLines(next)
  }

  const updateLineRentalSlots = (index: number, slots: number) => {
    const target = lines[index]
    if (!target) return
    const clamped = Math.min(Math.max(1, slots), maxRentalSlots)
    idempotencyKeyRef.current = null
    setVoucherPreview(null)
    const next = [...lines]
    next[index] = { ...target, rentalSlots: clamped }
    setLines(next)
  }

  const estimatedOrderTotal = lines.reduce((sum, l) => {
    const unit =
      l.itemType === 'RENTAL'
        ? BigInt(l.venueProduct.rentalPricePerSlot || '0') * BigInt(l.rentalSlots)
        : BigInt(l.venueProduct.venueSalePrice || l.venueProduct.product?.salePrice || '0')
    return sum + unit * BigInt(l.quantity)
  }, BigInt(0))

  const voucherDiscount = BigInt(voucherPreview?.discountAmount || '0')
  const estimatedFinalTotal =
    estimatedOrderTotal > voucherDiscount
      ? estimatedOrderTotal - voucherDiscount
      : BigInt(0)

  const handleSubmitOrder = () => {
    if (lines.length === 0 || !activeShopId) return
    const parsed = pickupInfoSchema.safeParse({
      receiverName: resolvedName,
      phoneNumber: resolvedPhone,
      pickupNote: pickupNote.trim() || undefined,
    })
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message ?? 'Thông tin người nhận không hợp lệ', 'error')
      return
    }

    void trackEvent({
      eventType: 'BEGIN_CHECKOUT',
      pageUrl: `/tai-khoan/bookings/${code}/dich-vu`,
      targetEntityType: 'Booking',
      targetEntityId: booking.id,
      searchDistrict: booking.district,
    })
    const utm = getUtmAttribution()
    createOrderMutation.mutate({
      shopId: activeShopId,
      venueId,
      bookingId: booking.id,
      channel: 'VENUE_PAGE',
      fulfillmentType: 'PICKUP_AT_VENUE',
      items: lines.map((l) => ({
        productId: l.venueProduct.productId,
        itemType: l.itemType,
        quantity: l.quantity,
        rentalSlots: l.itemType === 'RENTAL' ? l.rentalSlots : 1,
      })),
      voucherCode: voucherPreview?.code || undefined,
      pickupInfo: parsed.data,
      sessionId: getAnalyticsSessionId(),
      ...utm,
      clearFromCart: false,
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href={`/tai-khoan/bookings/${booking.bookingCode}`}
          className="inline-flex items-center gap-1.5 text-label font-bold text-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          <span>Quay lại lịch đặt {booking.bookingCode}</span>
        </Link>
      </div>

      <section className="rounded-lg bg-surface p-6">
        <h1 className="text-h2 font-bold text-primary">
          Mua nước & Thuê đồ tại {booking.court?.venue.name}
        </h1>
        <p className="mt-1 text-micro text-secondary">
          Nhận trực tiếp tại quầy lễ tân. Nếu lịch đặt sân đang giữ chỗ, bạn có thể thanh toán gộp 1 lần bằng VietQR hoặc Ví.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="flex flex-col gap-4 lg:col-span-7">
          {venueProductsQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : venueProducts.length === 0 ? (
            <EmptyState
              title="Cụm sân chưa mở bán dịch vụ tại quầy"
              description="Vui lòng liên hệ lễ tân trực tiếp khi đến sân."
            />
          ) : (
            venueProducts.map((vp) => {
              const p = vp.product
              if (!p) return null
              const canBuy = vp.venueStockQty > 0
              const canRent =
                canRentForBooking &&
                vp.rentalStockQty > 0 &&
                Boolean(vp.rentalPricePerSlot)

              return (
                <div
                  key={vp.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-4"
                >
                  <div>
                    <p className="text-body-bold font-bold text-primary">{p.name}</p>
                    <div className="mt-1 flex flex-wrap gap-2 text-micro">
                      {canBuy ? (
                        <Badge variant="shop">
                          Mua: {formatVnd(vp.venueSalePrice || p.salePrice)}
                        </Badge>
                      ) : null}
                      {canRent ? (
                        <Badge variant="success">
                          Thuê: {formatVnd(vp.rentalPricePerSlot || '0')}/ca
                        </Badge>
                      ) : vp.rentalStockQty > 0 && vp.rentalPricePerSlot && !canRentForBooking ? (
                        <Badge variant="neutral">
                          Thuê: {formatVnd(vp.rentalPricePerSlot)}/ca (cần thanh toán sân trước)
                        </Badge>
                      ) : null}
                      {!canBuy && !canRent && vp.venueStockQty <= 0 && vp.rentalStockQty <= 0 ? (
                        <Badge variant="neutral">Tạm hết hàng</Badge>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canBuy ? (
                      <Button
                        variant="shop"
                        onClick={() => addLine(vp, 'SALE')}
                        leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Chọn mua
                      </Button>
                    ) : null}
                    {canRent ? (
                      <Button
                        variant="booking"
                        onClick={() => addLine(vp, 'RENTAL')}
                        leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Chọn thuê
                      </Button>
                    ) : null}
                  </div>
                </div>
              )
            })
          )}
        </section>

        <aside className="flex h-fit flex-col gap-4 rounded-lg bg-surface p-6 lg:col-span-5">
          <h2 className="text-h2 font-bold text-primary">Đơn tại sân của bạn</h2>

          {lines.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-lg bg-surface-subtle p-6 text-center text-micro text-secondary">
              <ShoppingBag className="h-6 w-6" strokeWidth={1.75} />
              <p>Chọn sản phẩm hoặc dụng cụ thuê ở bên trái.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {lines.map((line, index) => (
                <div
                  key={`${line.venueProduct.id}-${line.itemType}`}
                  className="flex flex-col gap-2 rounded-md bg-surface-subtle p-3 text-micro"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-primary">{line.venueProduct.product?.name}</p>
                      <p className="text-secondary">
                        {line.itemType === 'RENTAL' ? 'Thuê tại sân' : 'Mua tại quầy'}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Xóa món"
                      onClick={() => {
                        idempotencyKeyRef.current = null
                        setVoucherPreview(null)
                        setLines((prev) => prev.filter((_, i) => i !== index))
                      }}
                      className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md text-secondary hover:bg-error-soft hover:text-error"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Giảm số lượng"
                        onClick={() => updateLineQuantity(index, -1)}
                        className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md border border-outline bg-surface text-primary hover:bg-surface-muted"
                      >
                        <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                      <span className="min-w-8 text-center font-mono text-label font-bold tabular-nums text-primary">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Tăng số lượng"
                        onClick={() => updateLineQuantity(index, 1)}
                        className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md border border-outline bg-surface text-primary hover:bg-surface-muted"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>

                    {line.itemType === 'RENTAL' && maxRentalSlots > 1 ? (
                      <label className="inline-flex items-center gap-1.5 text-micro text-secondary">
                        <span>Số ca:</span>
                        <select
                          aria-label="Chọn số ca thuê"
                          value={line.rentalSlots}
                          onChange={(e) =>
                            updateLineRentalSlots(index, Number(e.target.value))
                          }
                          className="h-11 rounded-md border border-outline bg-surface px-2 font-mono text-micro font-bold text-primary"
                        >
                          {Array.from({ length: maxRentalSlots }, (_, i) => i + 1).map(
                            (slot) => (
                              <option key={slot} value={slot}>
                                {slot} ca
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}

          <Input
            label="Người nhận tại sân"
            value={resolvedName}
            onChange={(e) => {
              idempotencyKeyRef.current = null
              setReceiverName(e.target.value)
            }}
            required
          />
          <Input
            label="Số điện thoại"
            value={resolvedPhone}
            onChange={(e) => {
              idempotencyKeyRef.current = null
              setPhoneNumber(e.target.value)
            }}
            required
          />
          <Input
            label="Ghi chú nhận đồ"
            value={pickupNote}
            onChange={(e) => {
              idempotencyKeyRef.current = null
              setPickupNote(e.target.value)
            }}
            placeholder="Ví dụ: Giao trước giờ đá 10 phút"
          />

          <VoucherPickerInput
            ariaLabel="Mã giảm giá dịch vụ tại sân"
            placeholder="Chọn hoặc nhập mã (VD: NUOCUONG10K)"
            value={voucherCode}
            disabled={!activeShopId}
            onChange={(next) => {
              idempotencyKeyRef.current = null
              setVoucherCode(next)
              if (voucherPreview) setVoucherPreview(null)
            }}
            onSelectVoucher={(code) => {
              if (activeShopId && estimatedOrderTotal > BigInt(0)) {
                validateVoucherMutation.mutate({
                  code,
                  orderAmount: estimatedOrderTotal.toString(),
                })
              }
            }}
            actionLabel="Áp mã"
            onAction={() =>
              validateVoucherMutation.mutate({
                code: voucherCode,
                orderAmount: estimatedOrderTotal.toString(),
              })
            }
            actionDisabled={
              !voucherCode.trim() || !activeShopId || estimatedOrderTotal <= BigInt(0)
            }
            isActionPending={validateVoucherMutation.isPending}
            appliedCode={voucherPreview?.code}
            accent="shop"
            targetType="ORDER"
            orderAmount={estimatedOrderTotal.toString()}
            shopId={activeShopId ?? undefined}
            helperText={
              !activeShopId
                ? 'Chọn sản phẩm ở bên trái để xem voucher khả dụng.'
                : voucherCode.trim() && !voucherPreview
                  ? 'Nhấn "Áp mã" để áp dụng mã giảm giá trước khi tạo đơn.'
                  : undefined
            }
          />

          <div className="flex flex-col gap-2 rounded-md bg-surface-subtle p-3 text-micro">
            <div className="flex items-center justify-between">
              <span className="text-secondary">Tạm tính dịch vụ</span>
              <span className="font-mono font-bold tabular-nums text-primary">
                {formatVnd(estimatedOrderTotal)}
              </span>
            </div>
            {voucherPreview ? (
              <div className="flex items-center justify-between text-shop">
                <span>Giảm giá ({voucherPreview.code})</span>
                <span className="font-mono font-bold tabular-nums">
                  -{formatVnd(voucherPreview.discountAmount)}
                </span>
              </div>
            ) : null}
            <div className="flex items-center justify-between pt-1">
              <span className="font-bold text-primary">Thanh toán dịch vụ</span>
              <span className="font-mono text-h2 font-bold tabular-nums text-shop">
                {formatVnd(estimatedFinalTotal)}
              </span>
            </div>
          </div>

          {createdOrder ? (
            <div className="flex flex-col gap-2">
              <Button variant="shop" size="cta" onClick={() => setPayOpen(true)}>
                Mở lại mã thanh toán ({createdOrder.orderCode})
              </Button>
              <Link
                href={`/tai-khoan/orders/${createdOrder.orderCode}`}
                className="text-center text-label font-bold text-shop hover:underline"
              >
                Xem chi tiết đơn hàng
              </Link>
            </div>
          ) : (
            <Button
              variant="shop"
              size="cta"
              disabled={lines.length === 0 || createOrderMutation.isPending}
              onClick={handleSubmitOrder}
            >
              {createOrderMutation.isPending ? 'Đang tạo đơn...' : 'Tạo đơn & Thanh toán'}
            </Button>
          )}
        </aside>
      </div>

      {createdOrder ? (
        <VietQrPaymentModal
          open={payOpen}
          onClose={() => setPayOpen(false)}
          title={
            payCombined
              ? `Thanh toán gộp ${booking.bookingCode} & ${createdOrder.orderCode}`
              : `Thanh toán ${createdOrder.orderCode}`
          }
          target={
            payCombined
              ? { bookingId: booking.id, orderId: createdOrder.id }
              : { orderId: createdOrder.id }
          }
          amount={
            payCombined
              ? (BigInt(booking.finalAmount) + BigInt(createdOrder.finalTotal)).toString()
              : createdOrder.finalTotal
          }
          expiresAt={payCombined ? booking.holdExpiresAt : null}
          onPaid={() => {
            void queryClient.invalidateQueries({ queryKey: ['booking', 'detail', code] })
            void queryClient.invalidateQueries({ queryKey: ['bookings', 'mine'] })
            void queryClient.invalidateQueries({ queryKey: ['orders', 'mine'] })
            router.push(`/tai-khoan/orders/${createdOrder.orderCode}`)
          }}
        />
      ) : null}
    </div>
  )
}
