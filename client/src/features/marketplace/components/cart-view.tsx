'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { Badge, Button, EmptyState, Skeleton } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { useMe } from '@/features/identity/hooks/use-auth'
import { useCart, useRemoveCartItem, useUpdateCartItem } from '../hooks/use-cart'

export function CartView() {
  const router = useRouter()
  const { data: me } = useMe()
  const cartQuery = useCart({ alwaysFetch: true })
  const updateMutation = useUpdateCartItem()
  const removeMutation = useRemoveCartItem()
  const [deselectedKeys, setDeselectedKeys] = useState<Set<string>>(
    () => new Set(),
  )

  const itemKey = (shopId: number, productId: number) => `${shopId}:${productId}`

  const toggleItem = (shopId: number, productId: number) => {
    const key = itemKey(shopId, productId)
    setDeselectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const toggleShopAll = (shopId: number, productIds: number[], allSelected: boolean) => {
    setDeselectedKeys((prev) => {
      const next = new Set(prev)
      for (const pid of productIds) {
        const key = itemKey(shopId, pid)
        if (allSelected) next.add(key)
        else next.delete(key)
      }
      return next
    })
  }

  if (cartQuery.isLoading) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        <Skeleton className="h-64 w-full" rounded="lg" />
      </main>
    )
  }

  if (cartQuery.isError) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        <EmptyState
          title="Không thể tải giỏ hàng"
          description={getApiErrorMessage(cartQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="shop" onClick={() => void cartQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      </main>
    )
  }

  const cart = cartQuery.data
  const shopGroups = cart?.shopGroups ?? []

  if (shopGroups.length === 0) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        <EmptyState
          title="Giỏ hàng của bạn đang trống"
          description="Hãy chọn vợt, giày hoặc phụ kiện thể thao từ cửa hàng."
          action={
            <Link href="/shop">
              <Button
                variant="shop"
                leftIcon={<ShoppingBag className="h-4 w-4" strokeWidth={1.75} />}
              >
                Khám phá cửa hàng
              </Button>
            </Link>
          }
        />
      </main>
    )
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-4 sm:p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary md:text-h1">
            Giỏ hàng của bạn
          </h1>
          <p className="mt-1 text-micro text-secondary">
            Tick chọn những sản phẩm bạn muốn thanh toán theo từng Shop; các sản phẩm chưa chọn sẽ được giữ lại trong giỏ.
          </p>
        </div>
        <span className="font-mono text-h2 font-bold tabular-nums text-shop">
          {cart?.totalQuantity ?? 0} sản phẩm
        </span>
      </section>

      <div className="flex flex-col gap-6">
        {shopGroups.map((group) => {
          const deliveryItems = group.allowDelivery
            ? group.items.filter(
                (item) => item.type === 'SALE' && !item.venueId && item.isValid,
              )
            : []
          const deliveryProductIds = deliveryItems.map((i) => i.productId)
          const selectedItems = deliveryItems.filter(
            (item) => !deselectedKeys.has(itemKey(group.shopId, item.productId)),
          )
          const allSelected =
            deliveryItems.length > 0 &&
            selectedItems.length === deliveryItems.length
          const selectedSubTotal = selectedItems.reduce(
            (sum, item) => sum + BigInt(item.lineTotal || '0'),
            BigInt(0),
          )
          const selectedQty = selectedItems.reduce(
            (sum, item) => sum + item.quantity,
            0,
          )
          const hasVenueItems = group.items.some((item) => Boolean(item.venueId))
          const canCheckoutDelivery =
            group.allowDelivery && selectedItems.length > 0
          const selectedIdsParam = selectedItems.map((i) => i.productId).join(',')
          const checkoutHref = `/shop/checkout?shopId=${group.shopId}&productIds=${selectedIdsParam}`

          return (
            <section
              key={group.shopId}
              className="flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  {deliveryItems.length > 0 ? (
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={() =>
                          toggleShopAll(group.shopId, deliveryProductIds, allSelected)
                        }
                        aria-label={`Chọn tất cả sản phẩm của ${group.shopName}`}
                        className="h-5 w-5 cursor-pointer accent-shop"
                      />
                    </label>
                  ) : null}
                  <Link
                    href={`/cua-hang/${group.shopSlug}`}
                    className="text-h2 font-bold text-primary hover:underline"
                  >
                    {group.shopName}
                  </Link>
                </div>
                <Badge variant={group.allowDelivery ? 'shop' : 'neutral'}>
                  {group.allowDelivery ? 'Hỗ trợ giao hàng' : 'Nhận tại cửa hàng'}
                </Badge>
              </div>

              <div className="flex flex-col gap-3">
                {group.items.map((item) => {
                  const thumb = item.thumbnailUrl || '/images/product-racket.png'
                  const isSelectable =
                    group.allowDelivery &&
                    item.type === 'SALE' &&
                    !item.venueId &&
                    item.isValid
                  const isChecked =
                    isSelectable &&
                    !deselectedKeys.has(itemKey(group.shopId, item.productId))

                  return (
                    <div
                      key={`${item.productId}-${item.type}-${item.venueId ?? 'online'}`}
                      className="flex flex-col justify-between gap-4 rounded-lg bg-surface-subtle p-4 sm:flex-row sm:items-center"
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!isSelectable}
                          onChange={() => toggleItem(group.shopId, item.productId)}
                          aria-label={`Chọn ${item.productName}`}
                          className="h-5 w-5 shrink-0 cursor-pointer accent-shop disabled:cursor-not-allowed disabled:opacity-40"
                        />
                        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md bg-surface-muted">
                          <Image
                            src={thumb}
                            alt={item.productName}
                            fill
                            unoptimized={thumb.startsWith('http')}
                            className="object-cover"
                          />
                        </div>
                        <div>
                          <Link
                            href={`/shop/product/${item.productSlug}`}
                            className="text-body-bold font-bold text-primary hover:underline"
                          >
                            {item.productName}
                          </Link>
                          <p className="font-mono text-micro tabular-nums text-secondary">
                            Đơn giá: {formatVnd(item.unitPrice)}
                          </p>
                          {item.venueName ? (
                            <div className="mt-1">
                              <Badge variant="neutral">
                                {item.type === 'RENTAL'
                                  ? `Thuê ${item.rentalSlots} ca tại ${item.venueName}`
                                  : `Nhận tại ${item.venueName}`}
                              </Badge>
                            </div>
                          ) : null}
                          {!item.isValid && item.invalidReason ? (
                            <p className="text-micro font-bold text-error">
                              {item.invalidReason}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end sm:gap-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label="Giảm số lượng"
                            disabled={updateMutation.isPending || item.quantity <= 1}
                            onClick={() =>
                              updateMutation.mutate({
                                productId: item.productId,
                                venueId: item.venueId ?? null,
                                type: item.type,
                                quantity: item.quantity - 1,
                              })
                            }
                            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md bg-surface text-primary hover:bg-surface-muted disabled:opacity-50"
                          >
                            <Minus className="h-4 w-4" strokeWidth={1.75} />
                          </button>
                          <span className="w-8 text-center font-mono text-body-bold font-bold tabular-nums text-primary">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label="Tăng số lượng"
                            disabled={
                              updateMutation.isPending ||
                              item.quantity >= Math.min(50, item.availableStock)
                            }
                            onClick={() =>
                              updateMutation.mutate({
                                productId: item.productId,
                                venueId: item.venueId ?? null,
                                type: item.type,
                                quantity: item.quantity + 1,
                              })
                            }
                            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md bg-surface text-primary hover:bg-surface-muted disabled:opacity-50"
                          >
                            <Plus className="h-4 w-4" strokeWidth={1.75} />
                          </button>
                        </div>

                        <span className="min-w-0 text-right font-mono text-body-bold font-bold tabular-nums text-shop sm:min-w-28">
                          {formatVnd(item.lineTotal)}
                        </span>

                        <button
                          type="button"
                          aria-label="Xóa sản phẩm"
                          disabled={removeMutation.isPending}
                          onClick={() =>
                            removeMutation.mutate({
                              productId: item.productId,
                              venueId: item.venueId ?? null,
                              type: item.type,
                            })
                          }
                          className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md text-secondary hover:bg-error-soft hover:text-error"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <div>
                  <p className="text-micro text-secondary">
                    Đã chọn {selectedItems.length}/{deliveryItems.length} mặt hàng ({selectedQty} sp)
                  </p>
                  <p className="font-mono text-h2 font-bold tabular-nums text-shop">
                    {formatVnd(selectedSubTotal.toString())}
                  </p>
                  {hasVenueItems ? (
                    <p className="text-micro text-secondary">
                      Sản phẩm nhận hoặc thuê tại sân được thanh toán trong mục Lịch đặt sân.
                    </p>
                  ) : null}
                </div>

                <Button
                  variant="shop"
                  size="cta"
                  disabled={!canCheckoutDelivery}
                  onClick={() => {
                    if (!me) {
                      router.push(`/login?next=${encodeURIComponent(checkoutHref)}`)
                      return
                    }
                    router.push(checkoutHref)
                  }}
                >
                  {!group.allowDelivery
                    ? 'Shop chỉ bán tại sân'
                    : deliveryItems.length === 0
                      ? 'Đặt đồ tại sân ở mục Lịch đặt'
                      : selectedItems.length === 0
                        ? 'Chọn sản phẩm để thanh toán'
                        : `Thanh toán (${selectedQty} sp)`}
                </Button>
              </div>
            </section>
          )
        })}
      </div>
    </main>
  )
}
