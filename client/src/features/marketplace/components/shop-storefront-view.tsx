'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Clock, MapPin, Phone } from 'lucide-react'
import { Badge, Button, EmptyState, Pagination, Skeleton } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatTimeShort } from '@/lib/format'
import { SupportChatButton } from '@/features/engage-promo/components/support-chat-button'
import { listProducts } from '../services/product.service'
import { getShopBySlug } from '../services/shop.service'
import { ProductCard } from './product-card'

export function ShopStorefrontView({ slug }: { slug: string }) {
  const [page, setPage] = useState(1)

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
          description={getApiErrorMessage(
            shopQuery.error,
            'Gian hàng không tồn tại hoặc đã tạm ngưng.',
          )}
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
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-4 sm:p-6">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-surface-subtle">
            <Image
              src={logoUrl}
              alt={shop.name}
              fill
              unoptimized={logoUrl.startsWith('http')}
              className="object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-h2 font-bold text-primary md:text-h1">{shop.name}</h1>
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
      ) : productsQuery.isError ? (
        <EmptyState
          title="Không thể tải sản phẩm của gian hàng"
          description={getApiErrorMessage(productsQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="shop" onClick={() => void productsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : products.length === 0 ? (
        <EmptyState
          title="Gian hàng chưa có sản phẩm"
          description="Shop đang cập nhật danh sách sản phẩm."
        />
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                pageUrl={`/cua-hang/${slug}`}
                shopAllowDelivery={shop.allowDelivery}
              />
            ))}
          </section>

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </>
      )}
    </main>
  )
}
