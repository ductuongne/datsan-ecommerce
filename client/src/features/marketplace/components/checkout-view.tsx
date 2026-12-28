'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { PortalRoleGuard } from '@/components/layout/portal-role-guard'
import { Button, EmptyState, Input, Select, Skeleton, Textarea } from '@/components/ui'
import { ApiClientError, createIdempotencyKey, getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { resolveVietnamProvinceName, VIETNAM_PROVINCES } from '@/lib/geo'
import { getAnalyticsSessionId, getUtmAttribution, trackEvent } from '@/lib/tracking'
import { useMyAddresses } from '@/features/identity/hooks/use-profile'
import { validateVoucher } from '@/features/engage-promo/services/voucher.service'
import { VoucherPickerInput } from '@/features/engage-promo/components/voucher-picker-input'
import { VietQrPaymentModal } from '@/features/match-payment/components/viet-qr-payment-modal'
import { useToast } from '@/providers/toast-provider'
import { useCart } from '../hooks/use-cart'
import { deliveryInfoSchema } from '../schemas/shop.schema'
import { createOrder } from '../services/order.service'
import { getProductBySlug } from '../services/product.service'
import type { UserRole } from '@/types/auth'
import type { VoucherValidationData } from '@/types/promo'
import type { OrderDetailItem } from '@/types/shop'

const CHECKOUT_ALLOWED_ROLES: readonly UserRole[] = ['USER', 'PARTNER', 'ADMIN']

export function CheckoutView() {
  return (
    <PortalRoleGuard allowedRoles={CHECKOUT_ALLOWED_ROLES}>
      <CheckoutViewInner />
    </PortalRoleGuard>
  )
}

function CheckoutViewInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const trackedCheckoutRef = useRef(false)
  const idempotencyKeyRef = useRef<string | null>(null)
  const getSubmissionKey = () => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey()
    }
    return idempotencyKeyRef.current
  }

  const buyNowSlug = searchParams.get('buyNowSlug')?.trim() || ''
  const isBuyNow = Boolean(buyNowSlug)
  const rawBuyNowQty = Number(searchParams.get('qty') || 1)
  const buyNowQty = Math.min(
    50,
    Math.max(1, Number.isFinite(rawBuyNowQty) ? Math.floor(rawBuyNowQty) : 1),
  )

  const shopIdParam = Number(searchParams.get('shopId') || 0)
  const productIdsParam = searchParams.get('productIds') || ''
  const selectedProductIds = useMemo(
    () =>
      new Set(
        productIdsParam
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isInteger(n) && n > 0),
      ),
    [productIdsParam],
  )

  const cartQuery = useCart({ alwaysFetch: !isBuyNow })
  const buyNowProductQuery = useQuery({
    queryKey: ['marketplace', 'product', buyNowSlug],
    queryFn: () => getProductBySlug(buyNowSlug),
    enabled: isBuyNow,
  })
  const addressesQuery = useMyAddresses()

  const buyNowProduct = buyNowProductQuery.data
  const shopGroups = cartQuery.data?.shopGroups ?? []
  const cartGroup =
    shopIdParam > 0
      ? (shopGroups.find((g) => g.shopId === shopIdParam) ?? null)
      : (shopGroups.find(
          (g) =>
            g.allowDelivery &&
            g.items.some(
              (item) => item.type === 'SALE' && !item.venueId && item.isValid,
            ),
        ) ??
        shopGroups[0] ??
        null)

  const checkoutShopId = isBuyNow
    ? (buyNowProduct?.shopId ?? 0)
    : (cartGroup?.shopId ?? 0)
  const checkoutShopName = isBuyNow
    ? (buyNowProduct?.shop?.name ?? `Shop #${buyNowProduct?.shopId ?? ''}`)
    : (cartGroup?.shopName ?? '')
  const checkoutAllowDelivery = isBuyNow
    ? Boolean(
        buyNowProduct &&
          buyNowProduct.businessType !== 'RENTAL_ONLY' &&
          buyNowProduct.isSellOnline &&
          buyNowProduct.shop?.allowDelivery !== false &&
          buyNowProduct.status === 'ACTIVE' &&
          buyNowProduct.onlineStockQty >= buyNowQty,
      )
    : Boolean(cartGroup?.allowDelivery)

  const checkoutItems = isBuyNow
    ? buyNowProduct
      ? [
          {
            productId: buyNowProduct.id,
            type: 'SALE' as const,
            venueId: undefined,
            productName: buyNowProduct.name,
            quantity: buyNowQty,
            rentalSlots: 1,
            lineTotal: (
              BigInt(buyNowProduct.salePrice || '0') * BigInt(buyNowQty)
            ).toString(),
          },
        ]
      : []
    : (cartGroup?.items ?? []).filter(
        (item) =>
          item.type === 'SALE' &&
          !item.venueId &&
          item.isValid &&
          (selectedProductIds.size === 0 || selectedProductIds.has(item.productId)),
      )

  const deliverySubTotal = checkoutItems.reduce(
    (sum, item) => sum + BigInt(item.lineTotal || '0'),
    BigInt(0),
  )

  const savedAddresses = addressesQuery.data ?? []
  const defaultAddr =
    savedAddresses.find((a) => a.isDefault) ??
    savedAddresses[0] ??
    null

  const [receiverName, setReceiverName] = useState<string | null>(null)
  const [phoneNumber, setPhoneNumber] = useState<string | null>(null)
  const [province, setProvince] = useState<string | null>(null)
  const [district, setDistrict] = useState<string | null>(null)
  const [fullAddress, setFullAddress] = useState<string | null>(null)
  const [customerNote, setCustomerNote] = useState('')
  const [voucherCode, setVoucherCode] = useState('')
  const [voucherPreview, setVoucherPreview] = useState<VoucherValidationData | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [createdOrder, setCreatedOrder] = useState<OrderDetailItem | null>(null)
  const [payOpen, setPayOpen] = useState(false)

  useEffect(() => {
    if (!checkoutShopId || trackedCheckoutRef.current) return
    trackedCheckoutRef.current = true
    void trackEvent({
      eventType: 'BEGIN_CHECKOUT',
      pageUrl: '/shop/checkout',
      targetEntityType: 'Shop',
      targetEntityId: checkoutShopId,
    })
  }, [checkoutShopId])

  const formatFullStreet = (addr: { street: string; ward?: string } | null) =>
    addr ? [addr.street, addr.ward].filter(Boolean).join(', ') : ''

  const applySavedAddress = (addrId: string) => {
    const found = savedAddresses.find((a) => a.id === addrId)
    if (!found) return
    idempotencyKeyRef.current = null
    setReceiverName(found.recipientName)
    setPhoneNumber(found.phoneNumber)
    setProvince(
      resolveVietnamProvinceName(found.province) ?? VIETNAM_PROVINCES[0].name,
    )
    setDistrict(found.district)
    setFullAddress(formatFullStreet(found))
  }

  const validateVoucherMutation = useMutation({
    mutationFn: (codeOverride?: string) => {
      const codeToCheck = (codeOverride ?? voucherCode).trim().toUpperCase()
      return validateVoucher({
        code: codeToCheck,
        targetType: 'ORDER',
        orderAmount: deliverySubTotal.toString(),
        shopId: checkoutShopId,
      })
    },
    onSuccess: (data) => {
      setVoucherPreview(data)
      showToast(`Áp dụng mã ${data.code} thành công`, 'success')
    },
    onError: (err) => {
      setVoucherPreview(null)
      const msg = getApiErrorMessage(err, 'Mã voucher không hợp lệ')
      showToast(msg, 'error')
    },
  })

  const createOrderMutation = useMutation({
    mutationFn: (payload: Parameters<typeof createOrder>[0]) =>
      createOrder(payload, getSubmissionKey()),
    onSuccess: (order) => {
      idempotencyKeyRef.current = null
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
      setCreatedOrder(order)
      setPayOpen(true)
      showToast(`Đã tạo đơn hàng ${order.orderCode}`, 'success')
    },
    onError: (err) => {
      if (
        err instanceof ApiClientError &&
        err.statusCode >= 400 &&
        err.statusCode < 500 &&
        err.statusCode !== 409
      ) {
        idempotencyKeyRef.current = null
      }
      const msg = getApiErrorMessage(err, 'Không thể tạo đơn hàng')
      setFormError(msg)
    },
  })

  if (isBuyNow ? buyNowProductQuery.isLoading : cartQuery.isLoading) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        <Skeleton className="h-96 w-full" rounded="lg" />
      </main>
    )
  }

  if (createdOrder) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        <EmptyState
          title={`Đơn hàng ${createdOrder.orderCode} đã được tạo`}
          description="Hoàn tất thanh toán để cửa hàng tiến hành xử lý đơn của bạn."
          action={
            <div className="flex gap-2">
              <Button variant="shop" onClick={() => setPayOpen(true)}>
                Mở lại mã thanh toán
              </Button>
              <Link href={`/tai-khoan/orders/${createdOrder.orderCode}`}>
                <Button variant="secondary">Xem chi tiết đơn</Button>
              </Link>
            </div>
          }
        />
        <VietQrPaymentModal
          open={payOpen}
          onClose={() => {
            setPayOpen(false)
            router.push(`/tai-khoan/orders/${createdOrder.orderCode}`)
          }}
          title={`Thanh toán đơn hàng ${createdOrder.orderCode}`}
          target={{ orderId: createdOrder.id }}
          amount={createdOrder.finalTotal}
          onPaid={() => {
            router.push(`/tai-khoan/orders/${createdOrder.orderCode}`)
          }}
        />
      </main>
    )
  }

  if (checkoutShopId === 0 || checkoutItems.length === 0) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        <EmptyState
          title="Không có sản phẩm để thanh toán"
          description={
            isBuyNow
              ? 'Sản phẩm không tồn tại hoặc hiện không khả dụng để mua online.'
              : 'Vui lòng chọn sản phẩm vào giỏ hàng trước khi thanh toán.'
          }
          action={
            <Link href={isBuyNow ? '/shop' : '/shop/cart'}>
              <Button variant="shop">
                {isBuyNow ? 'Về cửa hàng' : 'Quay lại giỏ hàng'}
              </Button>
            </Link>
          }
        />
      </main>
    )
  }

  const resolvedReceiverName = receiverName ?? defaultAddr?.recipientName ?? ''
  const resolvedPhone = phoneNumber ?? defaultAddr?.phoneNumber ?? ''
  const resolvedProvince =
    province ??
    (defaultAddr ? resolveVietnamProvinceName(defaultAddr.province) : null) ??
    VIETNAM_PROVINCES[0].name
  const resolvedDistrict = district ?? defaultAddr?.district ?? ''
  const resolvedAddress = fullAddress ?? formatFullStreet(defaultAddr)

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    setFormError(null)

    if (isBuyNow && buyNowProduct && buyNowQty > buyNowProduct.onlineStockQty) {
      setFormError(
        `Chỉ còn tối đa ${buyNowProduct.onlineStockQty} sản phẩm trong kho online`,
      )
      return
    }

    if (!checkoutAllowDelivery || checkoutItems.length === 0) {
      setFormError('Cửa hàng không hỗ trợ giao hàng hoặc không có sản phẩm giao tận nhà hợp lệ')
      return
    }

    const parsed = deliveryInfoSchema.safeParse({
      receiverName: resolvedReceiverName,
      phoneNumber: resolvedPhone,
      province: resolvedProvince,
      district: resolvedDistrict,
      fullAddress: resolvedAddress,
    })

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Thông tin giao hàng không hợp lệ')
      return
    }

    const utm = getUtmAttribution()
    createOrderMutation.mutate({
      shopId: checkoutShopId,
      channel: 'MARKETPLACE',
      fulfillmentType: 'DELIVERY',
      items: checkoutItems.map((item) => ({
        productId: item.productId,
        itemType: item.type,
        quantity: item.quantity,
        rentalSlots: item.rentalSlots,
      })),
      deliveryInfo: parsed.data,
      voucherCode: voucherPreview?.code || undefined,
      customerNote: customerNote.trim() || undefined,
      sessionId: getAnalyticsSessionId(),
      ...utm,
      clearFromCart: !isBuyNow,
    })
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
      <div>
        <Link
          href={isBuyNow ? `/shop/product/${buyNowSlug}` : '/shop/cart'}
          className="inline-flex items-center gap-1.5 text-label font-bold text-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          <span>{isBuyNow ? 'Quay lại sản phẩm' : 'Quay lại giỏ hàng'}</span>
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6 lg:col-span-7">
          <h1 className="text-h2 font-bold text-primary">Thông tin giao hàng ({checkoutShopName})</h1>

          {savedAddresses.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {savedAddresses.map((addr) => (
                <button
                  key={addr.id}
                  type="button"
                  onClick={() => applySavedAddress(addr.id)}
                  className="cursor-pointer rounded-md bg-surface-subtle px-3 py-2 text-left text-micro hover:bg-surface-muted"
                >
                  <p className="font-bold text-primary">
                    {addr.recipientName} ({addr.phoneNumber})
                  </p>
                  <p className="text-secondary">
                    {addr.street}, {addr.district}, {addr.province}
                  </p>
                </button>
              ))}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Người nhận"
              value={resolvedReceiverName}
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
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Tỉnh / Thành phố"
              value={resolvedProvince}
              onChange={(e) => {
                idempotencyKeyRef.current = null
                setProvince(e.target.value)
              }}
              options={VIETNAM_PROVINCES.map((p) => ({ value: p.name, label: p.name }))}
            />
            <Input
              label="Quận / Huyện"
              value={resolvedDistrict}
              onChange={(e) => {
                idempotencyKeyRef.current = null
                setDistrict(e.target.value)
              }}
              required
            />
          </div>

          <Input
            label="Địa chỉ chi tiết"
            value={resolvedAddress}
            onChange={(e) => {
              idempotencyKeyRef.current = null
              setFullAddress(e.target.value)
            }}
            required
          />

          <Textarea
            label="Ghi chú đơn hàng"
            rows={2}
            value={customerNote}
            onChange={(e) => {
              idempotencyKeyRef.current = null
              setCustomerNote(e.target.value)
            }}
            placeholder="Ví dụ: Giao giờ hành chính..."
          />
        </section>

        <aside className="flex h-fit flex-col gap-4 rounded-lg bg-surface p-6 lg:col-span-5">
          <h2 className="text-h2 font-bold text-primary">Tóm tắt đơn hàng</h2>

          <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4 text-micro">
            {checkoutItems.map((item) => (
              <div
                key={`${item.productId}-${item.type}-${item.venueId ?? 'online'}`}
                className="flex justify-between gap-2"
              >
                <span className="truncate text-primary">
                  {item.productName} x{item.quantity}
                </span>
                <span className="font-mono font-bold tabular-nums text-primary">
                  {formatVnd(item.lineTotal)}
                </span>
              </div>
            ))}
          </div>

          <VoucherPickerInput
            ariaLabel="Mã giảm giá của Shop"
            placeholder="Chọn hoặc nhập mã giảm giá"
            value={voucherCode}
            onChange={(next) => {
              idempotencyKeyRef.current = null
              setVoucherCode(next)
              if (voucherPreview) setVoucherPreview(null)
            }}
            onSelectVoucher={(code) => validateVoucherMutation.mutate(code)}
            actionLabel="Áp mã"
            onAction={() => validateVoucherMutation.mutate(undefined)}
            actionDisabled={!voucherCode.trim()}
            isActionPending={validateVoucherMutation.isPending}
            appliedCode={voucherPreview?.code}
            accent="shop"
            targetType="ORDER"
            orderAmount={deliverySubTotal.toString()}
            shopId={checkoutShopId}
            helperText={
              voucherCode.trim() && !voucherPreview
                ? 'Nhấn "Áp mã" để áp dụng mã giảm giá trước khi đặt.'
                : undefined
            }
          />

          <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4 text-micro">
            <div className="flex justify-between">
              <span className="text-secondary">Tạm tính hàng hóa</span>
              <span className="font-mono font-bold tabular-nums text-primary">
                {formatVnd(deliverySubTotal.toString())}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-secondary">Phí vận chuyển</span>
              <span className="font-mono font-bold tabular-nums text-primary">
                {formatVnd(30_000)}
              </span>
            </div>
            {voucherPreview ? (
              <div className="flex justify-between text-shop">
                <span>Giảm giá ({voucherPreview.code})</span>
                <span className="font-mono font-bold tabular-nums">
                  -{formatVnd(voucherPreview.discountAmount)}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between pt-2">
              <span className="text-body-bold font-bold text-primary">Tổng thanh toán</span>
              <span className="font-mono text-h2 font-bold tabular-nums text-shop">
                {formatVnd(
                  (() => {
                    const shippingFee = BigInt(30_000)
                    const discount = BigInt(voucherPreview?.discountAmount || '0')
                    const total = deliverySubTotal + shippingFee
                    return (total > discount ? total - discount : BigInt(0)).toString()
                  })(),
                )}
              </span>
            </div>
          </div>

          {isBuyNow && buyNowProduct && buyNowQty > buyNowProduct.onlineStockQty ? (
            <p className="text-micro font-bold text-error">
              Chỉ còn tối đa {buyNowProduct.onlineStockQty} sản phẩm trong kho online
            </p>
          ) : null}

          {formError ? <p className="text-micro font-bold text-error">{formError}</p> : null}

          <Button
            type="submit"
            variant="shop"
            size="cta"
            disabled={
              createOrderMutation.isPending ||
              !checkoutAllowDelivery ||
              checkoutItems.length === 0
            }
            className="w-full"
          >
            {createOrderMutation.isPending ? 'Đang tạo đơn...' : 'Đặt hàng & Thanh toán'}
          </Button>
        </aside>
      </form>
    </main>
  )
}
