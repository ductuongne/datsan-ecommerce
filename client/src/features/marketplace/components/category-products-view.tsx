'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { Badge, Button, EmptyState, Pagination, Skeleton } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { listCategories } from '../services/category.service'
import { listProducts } from '../services/product.service'
import { ProductCard } from './product-card'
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

  const categoriesQuery = useQuery({
    queryKey: ['marketplace', 'categories', 'tree'],
    queryFn: () => listCategories({ tree: true }),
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

      <section className="flex flex-col gap-3 rounded-lg bg-surface p-4 sm:p-6">
        <h1 className="text-h2 font-bold text-primary md:text-h1">{category.name}</h1>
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
          description={getApiErrorMessage(productsQuery.error, 'Vui lòng thử lại sau.')}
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
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                pageUrl={`/shop/${categorySlug}`}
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
