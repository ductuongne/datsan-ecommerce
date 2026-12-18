'use client'

import { useState } from 'react'
import Image from 'next/image'
import { useQuery } from '@tanstack/react-query'
import { Star } from 'lucide-react'
import { Button, EmptyState, Pagination, Skeleton } from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { formatDateTimeVi } from '@/lib/format'
import { getReviewSummary, listReviews } from '../services/review.service'

export function ReviewSection({
  venueId,
  productId,
}: {
  venueId?: number
  productId?: number
}) {
  const [page, setPage] = useState(1)

  const summaryQuery = useQuery({
    queryKey: ['reviews', 'summary', venueId ?? null, productId ?? null],
    queryFn: () => getReviewSummary({ venueId, productId }),
    enabled: Boolean(venueId || productId),
  })

  const reviewsQuery = useQuery({
    queryKey: ['reviews', 'list', venueId ?? null, productId ?? null, page],
    queryFn: () => listReviews({ venueId, productId, page, limit: 5 }),
    enabled: Boolean(venueId || productId),
  })

  const summary = summaryQuery.data
  const reviews = reviewsQuery.data?.data ?? []
  const meta = reviewsQuery.data?.meta

  return (
    <section className="flex flex-col gap-5 rounded-lg bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-h2 font-bold text-primary">Đánh giá từ khách hàng</h2>
          <p className="mt-1 text-micro text-secondary">
            Chỉ hiển thị đánh giá từ người dùng đã trải nghiệm thực tế.
          </p>
        </div>

        {summary ? (
          <div className="flex items-center gap-2 rounded-lg bg-surface-subtle px-4 py-2">
            <Star className="h-5 w-5 text-shop" fill="#C2410C" strokeWidth={1.75} />
            <span className="font-mono text-h2 font-bold tabular-nums text-primary">
              {Number(summary.averageRating || 0).toFixed(1)}
            </span>
            <span className="text-micro text-secondary">
              ({summary.reviewCount} đánh giá)
            </span>
          </div>
        ) : null}
      </div>

      {reviewsQuery.isLoading ? (
        <Skeleton className="h-40 w-full" rounded="lg" />
      ) : reviewsQuery.isError ? (
        <EmptyState
          title="Không thể tải đánh giá"
          description={
            reviewsQuery.error instanceof ApiClientError
              ? reviewsQuery.error.message
              : 'Vui lòng thử lại sau.'
          }
          action={
            <Button variant="secondary" onClick={() => void reviewsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : reviews.length === 0 ? (
        <p className="text-micro text-secondary">Chưa có đánh giá nào.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {reviews.map((rev) => (
            <article key={rev.id} className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-label font-bold text-primary">
                  {rev.user?.fullName ?? `Người dùng #${rev.userId}`}
                </p>
                <span className="font-mono text-micro tabular-nums text-secondary">
                  {formatDateTimeVi(rev.createdAt)}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={s <= rev.rating ? 'h-4 w-4 text-shop' : 'h-4 w-4 text-secondary'}
                    fill={s <= rev.rating ? '#C2410C' : 'none'}
                    strokeWidth={1.75}
                  />
                ))}
              </div>

              <p className="text-body text-primary">{rev.content}</p>

              {rev.mediaUrls.length > 0 ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {rev.mediaUrls.map((url) => (
                    <div
                      key={url}
                      className="relative h-16 w-16 overflow-hidden rounded-md bg-surface-muted"
                    >
                      <Image
                        src={url}
                        alt="Ảnh đánh giá"
                        fill
                        unoptimized={url.startsWith('http')}
                        className="object-cover"
                      />
                    </div>
                  ))}
                </div>
              ) : null}

              {rev.partnerReply ? (
                <div className="mt-2 rounded-md bg-surface p-3 text-micro">
                  <p className="font-bold text-booking">Phản hồi từ đối tác</p>
                  <p className="mt-1 text-primary">{rev.partnerReply}</p>
                </div>
              ) : null}
            </article>
          ))}

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </div>
      )}
    </section>
  )
}
