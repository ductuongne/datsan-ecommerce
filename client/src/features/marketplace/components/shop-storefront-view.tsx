'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Clock, MapPin, Phone, ShoppingBag } from 'lucide-react'
import { Badge, Button, EmptyState, Pagination, Skeleton } from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { formatTimeShort, formatVnd } from '@/lib/format'
import { SupportChatButton } from '@/features/engage-promo/components/support-chat-button'
import { useAddToCart } from '../hooks/use-cart'
import { listProducts } from '../services/product.service'
import { getShopBySlug } from '../services/shop.service'

export function ShopStorefrontView({ slug }: { slug: string }) {
  const [page, setPage] = useState(1)
  const addToCartMutation = useAddToCart()

  const shopQuery = useQuery({
    queryKey: ['marketplace', 'shop', slug],
    queryFn: () => getShopBySlug(slug),
  })

  const shop = shopQuery.data

  const productsQuery = useQuery({
    queryKey: ['marketplace', 'shop', shop?.id, 'products', page],
    queryFn: () => listProducts({ shopId: shop!.id, page, limit: 12 }),
    enabled: Boolean(shop),
  })

  if (shopQuery.isLoading) {
    return (
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
        <Skeleton className="h-44 w-full" rounded="lg" />
        <Skeleton className="h-80 w-full" rounded="lg" />
      </main>
    )
  }

  if (shopQuery.isError || !shop) {
    return (
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
        <EmptyState
          title="Không tìm thấy gian hàng"
          description={
            shopQuery.error instanceof ApiClientError
              ? shopQuery.error.message
              : 'Gian hàng không tồn tại hoặc đã tạm ngưng.'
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

  const products = productsQuery.data?.data ?? []
  const meta = productsQuery.data?.meta
  const logoUrl = shop.logoUrl || '/images/product-racket.png'

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div className="flex items-center gap-4">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-surface-subtle">
            <Image
              src={logoUrl}
              alt={shop.name}
              fill
              unoptimized={logoUrl.startsWith('http')}
              className="object-cover"
            />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-h1 font-bold text-primary">{shop.name}</h1>
              {shop.allowDelivery ? <Badge variant="shop">Hỗ trợ giao hàng</Badge> : null}
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-micro text-secondary">
              <MapPin className="h-4 w-4 shrink-0 text-shop" strokeWidth={1.75} />
              <span>{shop.fullAddress}</span>
            </p>
            <div className="mt-1 flex flex-wrap gap-4 text-micro text-secondary">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Clock className="h-4 w-4 text-shop" strokeWidth={1.75} />
                {formatTimeShort(shop.openTime)} - {formatTimeShort(shop.closeTime)}
              </span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Phone className="h-4 w-4 text-shop" strokeWidth={1.75} />
                {shop.phoneNumber}
              </span>
            </div>
          </div>
        </div>

        <SupportChatButton chatType="SHOP_SUPPORT" shopId={shop.id} label="Chat với Shop" />
      </section>

      {productsQuery.isLoading ? (
        <Skeleton className="h-72 w-full" rounded="lg" />
      ) : products.length === 0 ? (
        <EmptyState
          title="Gian hàng chưa có sản phẩm"
          description="Shop đang cập nhật danh sách sản phẩm."
        />
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {products.map((product) => {
              const thumb = product.thumbnailUrl || '/images/product-racket.png'
              return (
                <article
                  key={product.id}
                  className="flex flex-col justify-between gap-3 rounded-lg bg-surface p-4"
                >
                  <Link href={`/shop/product/${product.slug}`} className="flex flex-col gap-3">
                    <div className="relative aspect-square w-full overflow-hidden rounded-md bg-surface-subtle">
                      <Image
                        src={thumb}
                        alt={product.name}
                        fill
                        unoptimized={thumb.startsWith('http')}
                        sizes="(max-width: 1024px) 50vw, 25vw"
                        className="object-cover"
                      />
                    </div>
                    <div>
                      <h2 className="line-clamp-2 text-body-bold font-bold text-primary">
                        {product.name}
                      </h2>
                      <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-shop">
                        {formatVnd(product.salePrice)}
                      </p>
                    </div>
                  </Link>

                  <Button
                    variant="shop"
                    disabled={addToCartMutation.isPending || product.onlineStockQty <= 0}
                    onClick={() =>
                      addToCartMutation.mutate({
                        productId: product.id,
                        type: 'SALE',
                        quantity: 1,
                        pageUrl: `/cua-hang/${slug}`,
                      })
                    }
                    leftIcon={<ShoppingBag className="h-4 w-4" strokeWidth={1.75} />}
                  >
                    {product.onlineStockQty > 0 ? 'Thêm vào giỏ' : 'Hết hàng'}
                  </Button>
                </article>
              )
            })}
          </section>

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </>
      )}
    </main>
  )
}
