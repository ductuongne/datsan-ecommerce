'use client'

import Image from 'next/image'
import Link from 'next/link'
import { ShoppingBag, Star } from 'lucide-react'
import { Badge, Button, getButtonClassName } from '@/components/ui'
import { formatVnd } from '@/lib/format'
import { useAddToCart } from '../hooks/use-cart'
import { BUSINESS_TYPE_LABELS } from '../schemas/shop.schema'
import type { ProductItem } from '@/types/shop'

interface ProductCardProps {
  product: ProductItem
  pageUrl: string
  shopAllowDelivery?: boolean
  showAddToCart?: boolean
}

export function ProductCard({
  product,
  pageUrl,
  shopAllowDelivery,
  showAddToCart = true,
}: ProductCardProps) {
  const addToCart = useAddToCart()
  const thumb = product.thumbnailUrl || '/images/product-racket.png'
  const isRentalOnly = product.businessType === 'RENTAL_ONLY'
  const allowDelivery = shopAllowDelivery ?? product.shop?.allowDelivery ?? true
  const canBuyOnline = product.isSellOnline && allowDelivery
  const outOfStock =
    product.status === 'OUT_OF_STOCK' || product.onlineStockQty <= 0

  return (
    <article className="flex flex-col overflow-hidden rounded-lg bg-surface hover:bg-surface-subtle">
      <Link
        href={`/shop/product/${product.slug}`}
        className="relative aspect-[4/3] w-full bg-surface-subtle"
      >
        <Image
          src={thumb}
          alt={product.name}
          fill
          unoptimized={thumb.startsWith('http')}
          sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 25vw"
          className="object-cover"
        />
        <div className="absolute top-3 left-3">
          <Badge variant="shop">{BUSINESS_TYPE_LABELS[product.businessType]}</Badge>
        </div>
      </Link>

      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-micro font-bold text-secondary">{product.brandName}</span>
            <span className="inline-flex items-center gap-1 font-mono text-micro font-bold tabular-nums text-primary">
              <Star className="h-4 w-4 text-shop" strokeWidth={1.75} />
              {Number(product.averageRating || 0).toFixed(1)}
            </span>
          </div>
          <Link
            href={`/shop/product/${product.slug}`}
            className="line-clamp-2 text-body-bold font-bold text-primary hover:underline"
          >
            {product.name}
          </Link>
          {product.shop?.name ? (
            <p className="text-micro text-secondary">{product.shop.name}</p>
          ) : null}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-end justify-between gap-2">
            <p className="font-mono text-h2 font-bold tabular-nums text-shop">
              {isRentalOnly ? 'Thuê tại sân' : formatVnd(product.salePrice)}
            </p>
            {!isRentalOnly ? (
              <span className="font-mono text-micro tabular-nums text-secondary">
                Còn {product.onlineStockQty}
              </span>
            ) : null}
          </div>

          {showAddToCart ? (
            isRentalOnly ? (
              <Link
                href={`/shop/product/${product.slug}`}
                className={getButtonClassName({ variant: 'shop' })}
              >
                Xem chi tiết
              </Link>
            ) : (
              <Button
                variant="shop"
                disabled={addToCart.isPending || outOfStock || !canBuyOnline}
                onClick={() =>
                  addToCart.mutate({
                    productId: product.id,
                    type: 'SALE',
                    quantity: 1,
                    pageUrl,
                  })
                }
                leftIcon={<ShoppingBag className="h-4 w-4" strokeWidth={1.75} />}
              >
                {!canBuyOnline
                  ? 'Chỉ bán tại sân'
                  : outOfStock
                    ? 'Hết hàng'
                    : 'Thêm vào giỏ'}
              </Button>
            )
          ) : null}
        </div>
      </div>
    </article>
  )
}
