'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { Badge, Button, EmptyState, Input, Skeleton } from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { getBookingById, listMyBookings } from '@/features/booking-o2o/services/booking.service'
import { useMe } from '@/features/identity/hooks/use-auth'
import { VietQrPaymentModal } from '@/features/match-payment/components/viet-qr-payment-modal'
import { useToast } from '@/providers/toast-provider'
import { pickupInfoSchema } from '../schemas/shop.schema'
import { createOrder } from '../services/order.service'
import { listVenueProducts } from '../services/venue-product.service'
import type { OrderDetailItem, OrderItemType, VenueProductItem } from '@/types/shop'

interface SelectedServiceLine {
  venueProduct: VenueProductItem
  itemType: OrderItemType
  quantity: number
  rentalSlots: number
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

  const [lines, setLines] = useState<SelectedServiceLine[]>([])
  const [receiverName, setReceiverName] = useState<string | null>(null)
  const [phoneNumber, setPhoneNumber] = useState<string | null>(null)
  const [pickupNote, setPickupNote] = useState('')
  const [createdOrder, setCreatedOrder] = useState<OrderDetailItem | null>(null)
  const [payCombined, setPayCombined] = useState(false)
  const [payOpen, setPayOpen] = useState(false)

  const bookingQuery = useQuery({
    queryKey: ['booking', 'detail', code],
    queryFn: () => resolveBooking(code),
  })

  const booking = bookingQuery.data
  const venueId = booking?.court?.venueId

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
    setLines((prev) => {
      const maxStock =
        itemType === 'RENTAL' ? vp.rentalStockQty : vp.venueStockQty
      const idx = prev.findIndex(
        (l) => l.venueProduct.id === vp.id && l.itemType === itemType,
      )
      const currentQty = idx >= 0 ? prev[idx].quantity : 0
      if (currentQty + 1 > maxStock) {
        showToast(`Chỉ còn tối đa ${maxStock} sản phẩm`, 'error')
        return prev
      }
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 }
        return next
      }
      return [...prev, { venueProduct: vp, itemType, quantity: 1, rentalSlots: 1 }]
    })
  }

  const createOrderMutation = useMutation({
    mutationFn: createOrder,
    onSuccess: (order) => {
      setCreatedOrder(order)
      const canCombine =
        booking?.status === 'PENDING_HOLD' && booking.paymentMode === 'FULL_PAYMENT'
      setPayCombined(Boolean(canCombine))
      setPayOpen(true)
      showToast(`Đã tạo đơn tại sân ${order.orderCode}`, 'success')
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể tạo đơn tại sân'
      showToast(msg, 'error')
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

  const venueProducts = venueProductsQuery.data ?? []
  const resolvedName = receiverName ?? me?.fullName ?? ''
  const resolvedPhone = phoneNumber ?? me?.phoneNumber ?? ''
  const canRentForBooking =
    booking.status === 'CONFIRMED' || booking.status === 'CHECKED_IN'

  const estimatedOrderTotal = lines.reduce((sum, l) => {
    const unit =
      l.itemType === 'RENTAL'
        ? BigInt(l.venueProduct.rentalPricePerSlot || '0') * BigInt(l.rentalSlots)
        : BigInt(l.venueProduct.venueSalePrice || l.venueProduct.product?.salePrice || '0')
    return sum + unit * BigInt(l.quantity)
  }, BigInt(0))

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
      pickupInfo: parsed.data,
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
                  className="flex items-center justify-between gap-2 rounded-md bg-surface-subtle p-3 text-micro"
                >
                  <div>
                    <p className="font-bold text-primary">{line.venueProduct.product?.name}</p>
                    <p className="text-secondary">
                      {line.itemType === 'RENTAL' ? 'Thuê tại sân' : 'Mua tại quầy'} x{' '}
                      {line.quantity}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Xóa món"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-secondary hover:bg-error-soft hover:text-error"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <Input
            label="Người nhận tại sân"
            value={resolvedName}
            onChange={(e) => setReceiverName(e.target.value)}
            required
          />
          <Input
            label="Số điện thoại"
            value={resolvedPhone}
            onChange={(e) => setPhoneNumber(e.target.value)}
            required
          />
          <Input
            label="Ghi chú nhận đồ"
            value={pickupNote}
            onChange={(e) => setPickupNote(e.target.value)}
            placeholder="Ví dụ: Giao trước giờ đá 10 phút"
          />

          <div className="flex items-center justify-between rounded-md bg-surface-subtle p-3 text-micro">
            <span className="text-secondary">Tạm tính dịch vụ</span>
            <span className="font-mono text-h2 font-bold tabular-nums text-shop">
              {formatVnd(estimatedOrderTotal)}
            </span>
          </div>

          <Button
            variant="shop"
            size="cta"
            disabled={lines.length === 0 || createOrderMutation.isPending}
            onClick={handleSubmitOrder}
          >
            {createOrderMutation.isPending ? 'Đang tạo đơn...' : 'Tạo đơn & Thanh toán'}
          </Button>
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
            void queryClient.invalidateQueries({ queryKey: ['orders', 'mine'] })
            router.push(`/tai-khoan/orders/${createdOrder.orderCode}`)
          }}
        />
      ) : null}
    </div>
  )
}
