'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronUp, Search, ShoppingBag, SlidersHorizontal } from 'lucide-react'
import { Button, EmptyState, Pagination, Skeleton } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { listCategories } from '../services/category.service'
import { listProducts } from '../services/product.service'
import { ProductCard } from './product-card'
import type { ProductBusinessType } from '@/types/shop'

const BUSINESS_TYPES = [
  { value: 'ALL', label: 'Tất cả hình thức' },
  { value: 'SALE_ONLY', label: 'Chỉ mua lẻ' },
  { value: 'RENTAL_ONLY', label: 'Thuê tại sân' },
  { value: 'BOTH', label: 'Mua & Thuê' },
] as const

export function ShopBaseView() {
  const [categoryId, setCategoryId] = useState<number | 'ALL'>('ALL')
  const [businessFilter, setBusinessFilter] = useState<string>('ALL')
  const [keyword, setKeyword] = useState<string>('')
  const [page, setPage] = useState<number>(1)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false)
  const activeFilterCount =
    (categoryId !== 'ALL' ? 1 : 0) + (businessFilter !== 'ALL' ? 1 : 0)

  const categoriesQuery = useQuery({
    queryKey: ['marketplace', 'categories', 'flat'],
    queryFn: () => listCategories(),
    staleTime: 60_000,
  })

  const productsQuery = useQuery({
    queryKey: ['marketplace', 'products', page, categoryId, businessFilter, keyword],
    queryFn: () =>
      listProducts({
        page,
        limit: 9,
        ...(categoryId !== 'ALL' ? { categoryId } : {}),
        ...(businessFilter !== 'ALL'
          ? { businessType: businessFilter as ProductBusinessType }
          : {}),
        ...(keyword.trim() ? { search: keyword.trim() } : {}),
      }),
  })

  const categories = categoriesQuery.data ?? []
  const products = productsQuery.data?.data ?? []
  const meta = productsQuery.data?.meta

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-shop p-4 text-on-brand sm:p-6">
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
        <aside className="flex w-full shrink-0 flex-col gap-4 rounded-lg bg-surface p-4 sm:p-5 lg:w-64 lg:gap-6">
          <button
            type="button"
            aria-expanded={mobileFiltersOpen}
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            className="flex h-11 w-full cursor-pointer items-center justify-between rounded-md bg-surface-subtle px-3 text-label font-bold text-primary hover:bg-surface-muted lg:hidden"
          >
            <span className="inline-flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-shop" strokeWidth={1.75} />
              <span>
                Bộ lọc{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-micro text-secondary">
              <span>{mobileFiltersOpen ? 'Thu gọn' : 'Mở'}</span>
              {mobileFiltersOpen ? (
                <ChevronUp className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <ChevronDown className="h-4 w-4" strokeWidth={1.75} />
              )}
            </span>
          </button>

          <div className={cn('flex-col gap-6', mobileFiltersOpen ? 'flex' : 'hidden lg:flex')}>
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
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface p-4">
            <div className="relative w-full min-w-0 flex-1 sm:min-w-60">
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
              description={getApiErrorMessage(productsQuery.error, 'Vui lòng thử lại sau.')}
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
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} pageUrl="/shop" />
                ))}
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
