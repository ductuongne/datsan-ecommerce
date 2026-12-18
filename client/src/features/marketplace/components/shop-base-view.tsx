'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, ShoppingBag, Star } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Pagination,
  Skeleton,
  getButtonClassName,
} from '@/components/ui'
import { apiFetch, ApiClientError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatVnd } from '@/lib/format'
import { getAnalyticsSessionId, trackEvent } from '@/lib/tracking'
import { useToast } from '@/providers/toast-provider'
import type { CategoryItem, ProductItem } from '@/types/shop'

const BUSINESS_TYPES = [
  { value: 'ALL', label: 'Tất cả hình thức' },
  { value: 'SALE_ONLY', label: 'Chỉ mua lẻ' },
  { value: 'RENTAL_ONLY', label: 'Thuê tại sân' },
  { value: 'BOTH', label: 'Mua & Thuê' },
] as const

export function ShopBaseView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [categoryId, setCategoryId] = useState<number | 'ALL'>('ALL')
  const [businessFilter, setBusinessFilter] = useState<string>('ALL')
  const [keyword, setKeyword] = useState<string>('')
  const [page, setPage] = useState<number>(1)

  const categoriesQuery = useQuery({
    queryKey: ['marketplace', 'categories'],
    queryFn: async () => {
      const res = await apiFetch<CategoryItem[]>('/marketplace/categories')
      return res.data
    },
    staleTime: 60_000,
  })

  const productsQuery = useQuery({
    queryKey: ['marketplace', 'products', page, categoryId, businessFilter, keyword],
    queryFn: async () => {
      const params = new URLSearchParams()
      params.set('page', String(page))
      params.set('limit', '9')
      params.set('isSellOnline', 'true')
      if (categoryId !== 'ALL') params.set('categoryId', String(categoryId))
      if (businessFilter !== 'ALL') params.set('businessType', businessFilter)
      if (keyword.trim()) params.set('search', keyword.trim())
      return apiFetch<ProductItem[]>(`/marketplace/products?${params.toString()}`)
    },
  })

  const addToCartMutation = useMutation({
    mutationFn: async (productId: number) => {
      return apiFetch('/marketplace/cart/items', {
        method: 'POST',
        headers: {
          'x-session-id': getAnalyticsSessionId(),
        },
        body: {
          productId,
          type: 'SALE',
          quantity: 1,
        },
      })
    },
    onSuccess: (_data, productId) => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
      void trackEvent({
        eventType: 'ADD_TO_CART',
        pageUrl: '/shop',
        targetEntityType: 'PRODUCT',
        targetEntityId: productId,
      })
      showToast('Đã thêm sản phẩm vào giỏ hàng', 'success')
    },
    onError: (err) => {
      showToast(
        err instanceof ApiClientError ? err.message : 'Không thể thêm vào giỏ hàng',
        'error',
      )
    },
  })

  const categories = categoriesQuery.data ?? []
  const products = productsQuery.data?.data ?? []
  const meta = productsQuery.data?.meta

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-shop p-6 text-on-brand">
        <div className="flex flex-col gap-2">
          <span className="w-fit rounded-md bg-surface px-2.5 py-1 text-label font-bold text-shop">
            Sàn TMĐT & Cho thuê dụng cụ
          </span>
          <h1 className="text-h2 font-bold text-on-brand md:text-h1">
            Cửa hàng dụng cụ thể thao DatSanVN
          </h1>
          <p className="max-w-2xl text-body text-shop-soft">
            Mua sắm chính hãng giao tận nơi hoặc thuê vợt, giày, bóng nhận ngay tại sân khi
            check-in ca chơi.
          </p>
        </div>

        <Link
          href="/shop/cart"
          className="inline-flex h-11 items-center gap-2 rounded-md bg-surface px-4 text-body-bold font-bold text-shop hover:bg-shop-soft"
        >
          <ShoppingBag className="h-4 w-4" strokeWidth={1.75} />
          <span>Giỏ hàng</span>
        </Link>
      </section>

      <section className="flex flex-col gap-6 lg:flex-row">
        <aside className="flex w-full shrink-0 flex-col gap-6 rounded-lg bg-surface p-5 lg:w-64">
          <div className="flex flex-col gap-2">
            <p className="text-label font-bold text-primary">Danh mục</p>
            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => {
                  setCategoryId('ALL')
                  setPage(1)
                }}
                className={cn(
                  'flex h-11 cursor-pointer items-center rounded-md px-3 text-left text-label font-bold',
                  categoryId === 'ALL'
                    ? 'bg-shop-soft text-shop'
                    : 'text-primary hover:bg-surface-subtle',
                )}
              >
                Tất cả sản phẩm
              </button>
              {categories.map((cat) => {
                const active = categoryId === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setCategoryId(cat.id)
                      setPage(1)
                    }}
                    className={cn(
                      'flex h-11 cursor-pointer items-center rounded-md px-3 text-left text-label font-bold',
                      active
                        ? 'bg-shop-soft text-shop'
                        : 'text-primary hover:bg-surface-subtle',
                    )}
                  >
                    {cat.name}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-label font-bold text-primary">Hình thức</p>
            <div className="flex flex-col gap-1">
              {BUSINESS_TYPES.map((type) => {
                const active = businessFilter === type.value
                return (
                  <button
                    key={type.value}
                    type="button"
                    onClick={() => {
                      setBusinessFilter(type.value)
                      setPage(1)
                    }}
                    className={cn(
                      'flex h-11 cursor-pointer items-center rounded-md px-3 text-left text-label font-bold',
                      active
                        ? 'bg-shop text-on-brand'
                        : 'bg-surface-subtle text-primary hover:bg-surface-muted',
                    )}
                  >
                    {type.label}
                  </button>
                )
              })}
            </div>
          </div>

          <Button
            variant="secondary"
            onClick={() => {
              setCategoryId('ALL')
              setBusinessFilter('ALL')
              setKeyword('')
              setPage(1)
            }}
          >
            Đặt lại bộ lọc
          </Button>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface p-4">
            <div className="relative min-w-60 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-secondary"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value)
                  setPage(1)
                }}
                aria-label="Tìm sản phẩm thể thao"
                placeholder="Tìm vợt cầu lông, giày bóng đá, thương hiệu..."
                className="h-11 w-full rounded-md border border-outline bg-surface pr-3 pl-9 text-body text-primary placeholder:text-secondary"
              />
            </div>

            <span className="font-mono text-label font-bold tabular-nums text-secondary">
              {meta?.totalItems ?? products.length} sản phẩm
            </span>
          </div>

          {productsQuery.isLoading ? (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <Skeleton key={i} className="h-80 w-full" rounded="lg" />
              ))}
            </div>
          ) : productsQuery.isError ? (
            <EmptyState
              title="Không thể tải danh sách sản phẩm"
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
              title="Không tìm thấy sản phẩm phù hợp"
              description="Thử chọn danh mục khác hoặc đặt lại bộ lọc tìm kiếm."
              action={
                <Button
                  variant="shop"
                  onClick={() => {
                    setCategoryId('ALL')
                    setBusinessFilter('ALL')
                    setKeyword('')
                    setPage(1)
                  }}
                >
                  Đặt lại bộ lọc
                </Button>
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {products.map((product) => {
                  const thumb = product.thumbnailUrl || '/images/product-racket.png'
                  const isRentalOnly = product.businessType === 'RENTAL_ONLY'
                  return (
                    <div
                      key={product.id}
                      className="flex flex-col overflow-hidden rounded-lg bg-surface hover:bg-surface-subtle"
                    >
                      <Link
                        href={`/shop/product/${product.slug}`}
                        className="relative aspect-[4/3] w-full bg-surface-subtle"
                      >
                        <Image
                          src={thumb}
                          alt={product.name}
                          fill
                          unoptimized={thumb.startsWith('http')}
                          sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
                          className="object-cover"
                        />
                        <div className="absolute top-3 left-3">
                          <Badge variant="shop">
                            {isRentalOnly
                              ? 'Thuê tại sân'
                              : product.businessType === 'BOTH'
                                ? 'Mua & Thuê'
                                : 'Mua lẻ'}
                          </Badge>
                        </div>
                      </Link>

                      <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-micro font-bold text-secondary">
                              {product.brandName}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-micro font-bold tabular-nums text-primary">
                              <Star className="h-4 w-4 text-shop" strokeWidth={1.75} />
                              {Number(product.averageRating || 0).toFixed(1)} ({product.reviewCount})
                            </span>
                          </div>
                          <Link
                            href={`/shop/product/${product.slug}`}
                            className="text-body-bold font-bold text-primary hover:underline"
                          >
                            {product.name}
                          </Link>
                          <p className="text-micro text-secondary">
                            Gian hàng: {product.shop?.name ?? 'DatSanVN'}
                          </p>
                        </div>

                        <div className="flex flex-col gap-3">
                          <div className="flex items-end justify-between gap-2">
                            <div>
                              <p className="font-mono text-h2 font-bold tabular-nums text-shop">
                                {formatVnd(product.salePrice)}
                              </p>
                              <p className="text-micro text-secondary">
                                {isRentalOnly ? 'Giá thuê tham khảo' : 'Giá niêm yết'}
                              </p>
                            </div>
                            <span className="font-mono text-micro tabular-nums text-secondary">
                              Còn {product.onlineStockQty}
                            </span>
                          </div>
                          {isRentalOnly ? (
                            <Link
                              href={`/shop/product/${product.slug}`}
                              className={getButtonClassName({ variant: 'shop', size: 'cta' })}
                            >
                              Xem chi tiết
                            </Link>
                          ) : (
                            <Button
                              variant="shop"
                              size="cta"
                              disabled={addToCartMutation.isPending || product.onlineStockQty <= 0}
                              onClick={() => addToCartMutation.mutate(product.id)}
                            >
                              {product.onlineStockQty <= 0 ? 'Hết hàng' : 'Thêm vào giỏ'}
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              {meta ? (
                <Pagination
                  page={meta.page}
                  totalPages={meta.totalPages}
                  onPageChange={setPage}
                />
              ) : null}
            </>
          )}
        </div>
      </section>
    </main>
  )
}
