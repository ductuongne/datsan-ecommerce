'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Rss } from 'lucide-react'
import { Badge, Button, EmptyState, Pagination, Skeleton, getButtonClassName } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatDateVi } from '@/lib/format'
import { useDebounce } from '@/hooks/use-debounce'
import { SPORT_LABELS, SPORT_OPTIONS } from '@/features/booking-o2o/schemas/booking.schema'
import { listArticles } from '../services/seo-article.service'
import type { SportType } from '@/types/booking'

export function BlogListView() {
  const [sportType, setSportType] = useState<SportType | ''>('')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [page, setPage] = useState(1)

  const articlesQuery = useQuery({
    queryKey: ['blog', 'articles', sportType, debouncedSearch, page],
    queryFn: () =>
      listArticles({
        status: 'PUBLISHED',
        sportType: sportType || undefined,
        search: debouncedSearch || undefined,
        page,
        limit: 9,
      }),
  })

  const articles = articlesQuery.data?.data ?? []
  const meta = articlesQuery.data?.meta

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-4 sm:p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary md:text-h1">Cẩm nang thể thao DatSanVN</h1>
          <p className="mt-1 text-micro text-secondary">
            Kinh nghiệm chọn sân, chọn vợt, giày thi đấu và mẹo ghép kèo theo từng khu vực.
          </p>
        </div>

        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <input
            type="text"
            aria-label="Tìm bài viết cẩm nang"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm bài viết..."
            className="h-11 w-full rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary sm:w-auto"
          />
          <select
            aria-label="Lọc theo bộ môn"
            value={sportType}
            onChange={(e) => {
              setSportType(e.target.value as SportType | '')
              setPage(1)
            }}
            className="h-11 w-full rounded-md border border-outline bg-surface px-3 text-body text-primary sm:w-auto"
          >
            <option value="">Tất cả môn</option>
            {SPORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <a
            href="/blog/rss.xml"
            target="_blank"
            rel="noopener noreferrer"
            className={getButtonClassName({
              variant: 'secondary',
              className: 'w-full sm:w-auto',
            })}
          >
            <Rss className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>RSS Feed</span>
          </a>
        </div>
      </section>

      {articlesQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-72 w-full" rounded="lg" />
          ))}
        </div>
      ) : articlesQuery.isError ? (
        <EmptyState
          title="Không thể tải bài viết"
          description={
            getApiErrorMessage(articlesQuery.error, 'Vui lòng thử lại sau.')
          }
          action={
            <Button variant="booking" onClick={() => void articlesQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : articles.length === 0 ? (
        <EmptyState
          title="Chưa có bài viết nào"
          description="Cẩm nang thể thao đang được cập nhật."
        />
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {articles.map((article) => {
              const thumb = article.thumbnailUrl || '/images/hero-sports.png'
              return (
                <Link
                  key={article.id}
                  href={`/blog/${article.slug}`}
                  className="flex flex-col justify-between gap-3 rounded-lg bg-surface p-4 hover:bg-surface-subtle"
                >
                  <div className="flex flex-col gap-3">
                    <div className="relative aspect-[16/9] w-full overflow-hidden rounded-md bg-surface-muted">
                      <Image
                        src={thumb}
                        alt={article.title}
                        fill
                        unoptimized={thumb.startsWith('http')}
                        sizes="(max-width: 1024px) 100vw, 33vw"
                        className="object-cover"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="neutral">{article.targetDistrict}</Badge>
                      {article.sportType ? (
                        <Badge variant="success">{SPORT_LABELS[article.sportType]}</Badge>
                      ) : null}
                    </div>
                    <h2 className="line-clamp-2 text-body-bold font-bold text-primary">
                      {article.title}
                    </h2>
                  </div>
                  <p className="font-mono text-micro tabular-nums text-secondary">
                    {article.publishedAt ? formatDateVi(article.publishedAt) : ''} |{' '}
                    {article.viewCount} lượt xem
                  </p>
                </Link>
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
