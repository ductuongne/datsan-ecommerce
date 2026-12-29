'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ShoppingBag, Star, Store, Zap } from 'lucide-react'
import { Badge, Button, EmptyState, Skeleton } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { trackEvent } from '@/lib/tracking'
import { useMe } from '@/features/identity/hooks/use-auth'
import { ReviewSection } from '@/features/engage-promo/components/review-section'
import { SupportChatButton } from '@/features/engage-promo/components/support-chat-button'
import { ShareButton } from '@/features/engage-promo/components/share-button'
import { useAddToCart } from '../hooks/use-cart'
import { BUSINESS_TYPE_LABELS } from '../schemas/shop.schema'
import { getProductBySlug } from '../services/product.service'

export function ProductDetailView({ slug }: { slug: string }) {
  const router = useRouter()
  const { data: me } = useMe()
  const trackedIdRef = useRef<number | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [selectedImgIdx, setSelectedImgIdx] = useState(0)
  const addToCartMutation = useAddToCart()

  const productQuery = useQuery({
    queryKey: ['marketplace', 'product', slug],
    queryFn: () => getProductBySlug(slug),
  })

  const product = productQuery.data

  useEffect(() => {
    if (!product || trackedIdRef.current === product.id) return
    trackedIdRef.current = product.id
    void trackEvent({
      eventType: 'VIEW_PRODUCT',
      pageUrl: `/shop/product/${slug}`,
      targetEntityType: 'Product',
      targetEntityId: product.id,
    })
  }, [product, slug])

  if (productQuery.isLoading) {
    return (
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
        <Skeleton className="h-96 w-full" rounded="lg" />
      </main>
    )
  }

  if (productQuery.isError || !product) {
    return (
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
        <EmptyState
          title="Không tìm thấy sản phẩm"
          description={
            getApiErrorMessage(productQuery.error, 'Sản phẩm không tồn tại hoặc đã ngừng kinh doanh.')
          }
          action={
            <Link href="/shop">
              <Button variant="shop">Về cửa hàng</Button>
            </Link>
          }
        />
      </main>
    )
  }

  const galleryImages = Array.from(
    new Set([product.thumbnailUrl, ...(product.imageUrls ?? [])].filter(Boolean)),
  )
  const resolvedGallery =
    galleryImages.length > 0 ? galleryImages : ['/images/product-racket.png']
  const activeImgIdx =
    selectedImgIdx < resolvedGallery.length ? selectedImgIdx : 0
  const coverUrl = resolvedGallery[activeImgIdx]
  const canBuyOnline =
    product.isSellOnline && product.shop?.allowDelivery !== false
  const outOfStock =
    product.status === 'OUT_OF_STOCK' || product.onlineStockQty <= 0

  const handleBuyNow = () => {
    if (outOfStock || !canBuyOnline) return
    const safeQty = Math.min(
      50,
      Math.max(1, Math.min(quantity, product.onlineStockQty)),
    )
    const checkoutUrl = `/shop/checkout?buyNowSlug=${encodeURIComponent(product.slug)}&qty=${safeQty}`
    if (!me) {
      router.push(`/login?next=${encodeURIComponent(checkoutUrl)}`)
      return
    }
    router.push(checkoutUrl)
  }

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
      <div>
        <Link
          href="/shop"
          className="inline-flex items-center gap-1.5 text-label font-bold text-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          <span>Quay lại cửa hàng</span>
        </Link>
      </div>

      <section className="grid grid-cols-1 gap-6 rounded-lg bg-surface p-4 sm:p-6 lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-5">
          <div className="relative aspect-square overflow-hidden rounded-lg bg-surface-subtle">
            <Image
              src={coverUrl}
              alt={product.name}
              fill
              unoptimized={coverUrl.startsWith('http')}
              sizes="(max-width: 1024px) 100vw, 40vw"
              className="object-cover"
            />
          </div>
          {resolvedGallery.length > 1 ? (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {resolvedGallery.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  aria-label={`Xem ảnh sản phẩm ${idx + 1}`}
                  aria-pressed={idx === activeImgIdx}
                  onClick={() => setSelectedImgIdx(idx)}
                  className={`relative h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-md bg-surface-subtle ${
                    idx === activeImgIdx
                      ? 'ring-2 ring-shop'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  <Image
                    src={url}
                    alt={`${product.name} ${idx + 1}`}
                    fill
                    unoptimized={url.startsWith('http')}
                    sizes="56px"
                    className="object-cover"
                  />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col justify-between gap-5 lg:col-span-7">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="shop">{product.brandName}</Badge>
              <Badge variant="neutral">{BUSINESS_TYPE_LABELS[product.businessType]}</Badge>
              <span className="inline-flex items-center gap-1 font-mono text-micro font-bold tabular-nums text-primary">
                <Star className="h-4 w-4 text-shop" strokeWidth={1.75} />
                {Number(product.averageRating || 0).toFixed(1)} ({product.reviewCount} đánh giá)
              </span>
            </div>

            <h1 className="text-h2 font-bold text-primary md:text-h1">{product.name}</h1>

            {product.businessType === 'RENTAL_ONLY' ? (
              <p className="rounded-md bg-booking-soft p-3 text-body-bold font-bold text-booking">
                Sản phẩm chỉ cho thuê trực tiếp tại các cụm sân
              </p>
            ) : (
              <p className="font-mono text-h2 font-bold tabular-nums text-shop md:text-h1">
                {formatVnd(product.salePrice)}
              </p>
            )}

            {product.specs ? (
              <p className="rounded-md bg-surface-subtle p-3 text-micro text-primary">
                Thông số: {product.specs}
              </p>
            ) : null}

            <p className="text-body text-secondary">{product.description}</p>
          </div>

          <div className="flex flex-col gap-4">
            {product.businessType === 'RENTAL_ONLY' ? null : (
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-label font-bold text-primary">
                  <span>Số lượng</span>
                  <input
                    type="number"
                    min={1}
                    max={Math.min(50, Math.max(1, product.onlineStockQty))}
                    value={quantity}
                    onChange={(e) => {
                      const maxQty = Math.min(50, Math.max(1, product.onlineStockQty))
                      setQuantity(Math.min(maxQty, Math.max(1, Number(e.target.value) || 1)))
                    }}
                    className="h-11 w-20 rounded-md border border-outline bg-surface px-3 font-mono text-body tabular-nums text-primary"
                  />
                </label>

                <Button
                  variant="secondary"
                  size="cta"
                  disabled={addToCartMutation.isPending || outOfStock || !canBuyOnline}
                  onClick={() =>
                    addToCartMutation.mutate({
                      productId: product.id,
                      type: 'SALE',
                      quantity,
                      pageUrl: `/shop/product/${slug}`,
                    })
                  }
                  leftIcon={<ShoppingBag className="h-4 w-4" strokeWidth={1.75} />}
                >
                  {!canBuyOnline
                    ? 'Chỉ bán tại cửa hàng/sân'
                    : outOfStock
                      ? 'Tạm hết hàng'
                      : 'Thêm vào giỏ hàng'}
                </Button>

                <Button
                  variant="shop"
                  size="cta"
                  disabled={outOfStock || !canBuyOnline}
                  onClick={handleBuyNow}
                  leftIcon={<Zap className="h-4 w-4" strokeWidth={1.75} />}
                >
                  Mua ngay
                </Button>
              </div>
            )}

            {product.shop ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-subtle p-4">
                <div className="flex items-center gap-2">
                  <Store className="h-5 w-5 text-shop" strokeWidth={1.75} />
                  <div>
                    <Link
                      href={`/cua-hang/${product.shop.slug}`}
                      className="text-body-bold font-bold text-primary hover:underline"
                    >
                      {product.shop.name}
                    </Link>
                    <p className="text-micro text-secondary">
                      {product.shop.district}, {product.shop.province}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <ShareButton
                    path={`/shop/product/${product.slug}`}
                    campaign={`share_sp_${product.slug}`}
                    content="product_detail"
                  />
                  <SupportChatButton
                    chatType="SHOP_SUPPORT"
                    shopId={product.shopId}
                    label="Chat với Shop"
                  />
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <ReviewSection productId={product.id} />
    </main>
  )
}
