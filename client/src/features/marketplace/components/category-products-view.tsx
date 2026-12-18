'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ShoppingBag } from 'lucide-react'
import { Badge, Button, EmptyState, Pagination, Skeleton } from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { useAddToCart } from '../hooks/use-cart'
import { BUSINESS_TYPE_LABELS } from '../schemas/shop.schema'
import { listCategories } from '../services/category.service'
import { listProducts } from '../services/product.service'
import type { CategoryItem } from '@/types/shop'

function findCategoryBySlug(categories: CategoryItem[], slug: string): CategoryItem | null {
  for (const cat of categories) {
    if (cat.slug === slug) return cat
    if (cat.children) {
      const child = findCategoryBySlug(cat.children, slug)
      if (child) return child
    }
  }
  return null
}

export function CategoryProductsView({ categorySlug }: { categorySlug: string }) {
  const [page, setPage] = useState(1)
  const addToCartMutation = useAddToCart()

  const categoriesQuery = useQuery({
    queryKey: ['marketplace', 'categories'],
    queryFn: () => listCategories(),
  })

  const category = categoriesQuery.data
    ? findCategoryBySlug(categoriesQuery.data, categorySlug)
    : null

  const productsQuery = useQuery({
    queryKey: ['marketplace', 'products', 'category', category?.id ?? categorySlug, page],
    queryFn: () =>
      listProducts({
        page,
        limit: 12,
        categoryId: category?.id,
        isSellOnline: true,
      }),
    enabled: Boolean(category),
  })

  if (categoriesQuery.isLoading) {
    return (
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
        <Skeleton className="h-32 w-full" rounded="lg" />
        <Skeleton className="h-80 w-full" rounded="lg" />
      </main>
    )
  }

  if (!category) {
    return (
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
        <EmptyState
          title="Không tìm thấy danh mục"
          description="Danh mục sản phẩm không tồn tại hoặc đã bị ẩn."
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

      <section className="flex flex-col gap-3 rounded-lg bg-surface p-6">
        <h1 className="text-h1 font-bold text-primary">{category.name}</h1>
        {category.children && category.children.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {category.children.map((child) => (
              <Link key={child.id} href={`/shop/${child.slug}`}>
                <Badge variant="shop">{child.name}</Badge>
              </Link>
            ))}
          </div>
        ) : null}
      </section>

      {productsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-72 w-full" rounded="lg" />
          ))}
        </div>
      ) : productsQuery.isError ? (
        <EmptyState
          title="Không thể tải sản phẩm"
          description={
            productsQuery.error instanceof ApiClientError
              ? productsQuery.error.message
              : 'Vui lòng thử lại sau.'
          }
          action={
            <Button variant="shop" onClick={() => void productsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : products.length === 0 ? (
        <EmptyState
          title="Chưa có sản phẩm trong danh mục này"
          description="Hãy khám phá các danh mục dụng cụ thể thao khác."
          action={
            <Link href="/shop">
              <Button variant="shop">Xem tất cả sản phẩm</Button>
            </Link>
          }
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
                      <Badge variant="neutral">{BUSINESS_TYPE_LABELS[product.businessType]}</Badge>
                      <h2 className="mt-1.5 line-clamp-2 text-body-bold font-bold text-primary">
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
                        pageUrl: `/shop/${categorySlug}`,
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
