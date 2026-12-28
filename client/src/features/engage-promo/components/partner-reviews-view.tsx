'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageSquareReply, Star } from 'lucide-react'
import {
  Button,
  EmptyState,
  Modal,
  Pagination,
  Skeleton,
  Textarea,
} from '@/components/ui'
import { ApiClientError, getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatDateTimeVi } from '@/lib/format'
import { listMyVenues } from '@/features/booking-o2o/services/venue.service'
import { listProducts } from '@/features/marketplace/services/product.service'
import { getMyShop } from '@/features/marketplace/services/shop.service'
import { useToast } from '@/providers/toast-provider'
import { listReviews, replyReview } from '../services/review.service'
import type { ReviewItem } from '@/types/promo'

type ReviewTargetTab = 'VENUE' | 'PRODUCT'

export function PartnerReviewsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [tab, setTab] = useState<ReviewTargetTab>('VENUE')
  const [selectedVenueId, setSelectedVenueId] = useState<number>(0)
  const [selectedProductId, setSelectedProductId] = useState<number>(0)
  const [ratingFilter, setRatingFilter] = useState('')
  const [unrepliedOnly, setUnrepliedOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [replyTarget, setReplyTarget] = useState<ReviewItem | null>(null)
  const [replyText, setReplyText] = useState('')

  const venuesQuery = useQuery({
    queryKey: ['partner', 'venues', 'mine', 'reviews'],
    queryFn: () => listMyVenues({ page: 1, limit: 50 }),
  })

  const shopQuery = useQuery({
    queryKey: ['partner', 'shop', 'me', 'reviews'],
    queryFn: async () => {
      try {
        return await getMyShop()
      } catch (err) {
        if (err instanceof ApiClientError && err.statusCode === 404) return null
        throw err
      }
    },
    enabled: tab === 'PRODUCT',
  })

  const shop = shopQuery.data

  const productsQuery = useQuery({
    queryKey: ['partner', 'products', shop?.id, 'reviews'],
    queryFn: () => listProducts({ shopId: shop!.id, includeAll: true, page: 1, limit: 100 }),
    enabled: tab === 'PRODUCT' && Boolean(shop?.id),
  })

  const venues = venuesQuery.data?.data ?? []
  const products = productsQuery.data?.data ?? []
  const activeVenueId = selectedVenueId || venues[0]?.id || 0
  const activeProductId = selectedProductId || products[0]?.id || 0

  const reviewsQuery = useQuery({
    queryKey: [
      'partner',
      'reviews',
      tab,
      tab === 'VENUE' ? activeVenueId : activeProductId,
      ratingFilter,
      unrepliedOnly,
      page,
    ],
    queryFn: () =>
      tab === 'VENUE'
        ? listReviews({
            venueId: activeVenueId,
            rating: ratingFilter ? Number(ratingFilter) : undefined,
            unrepliedOnly: unrepliedOnly || undefined,
            page,
            limit: 10,
          })
        : listReviews({
            productId: activeProductId,
            rating: ratingFilter ? Number(ratingFilter) : undefined,
            unrepliedOnly: unrepliedOnly || undefined,
            page,
            limit: 10,
          }),
    enabled: tab === 'VENUE' ? Boolean(activeVenueId) : Boolean(activeProductId),
  })

  const replyMutation = useMutation({
    mutationFn: () => replyReview(replyTarget!.id, replyText.trim()),
    onSuccess: () => {
      setReplyTarget(null)
      setReplyText('')
      void queryClient.invalidateQueries({ queryKey: ['partner', 'reviews'] })
      showToast('Đã gửi phản hồi đánh giá', 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể gửi phản hồi'), 'error')
    },
  })

  const reviews = reviewsQuery.data?.data ?? []
  const meta = reviewsQuery.data?.meta
  const hasSelection = tab === 'VENUE' ? Boolean(activeVenueId) : Boolean(activeProductId)

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary">Đánh giá từ khách hàng</h1>
            <p className="mt-1 text-micro text-secondary">
              Xem và phản hồi đánh giá thực tế tại cụm sân và sản phẩm Shop của bạn.
            </p>
          </div>

          {tab === 'VENUE' && venues.length > 0 ? (
            <select
              aria-label="Chọn cụm sân"
              value={activeVenueId}
              onChange={(e) => {
                setSelectedVenueId(Number(e.target.value))
                setPage(1)
              }}
              className="h-11 w-full rounded-md border border-outline bg-surface px-3 text-body text-primary sm:w-auto"
            >
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          ) : null}

          {tab === 'PRODUCT' && products.length > 0 ? (
            <select
              aria-label="Chọn sản phẩm"
              value={activeProductId}
              onChange={(e) => {
                setSelectedProductId(Number(e.target.value))
                setPage(1)
              }}
              className="h-11 w-full rounded-md border border-outline bg-surface px-3 text-body text-primary sm:w-auto sm:max-w-xs"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTab('VENUE')
              setPage(1)
            }}
            className={cn(
              'h-11 cursor-pointer rounded-md px-4 text-label font-bold',
              tab === 'VENUE'
                ? 'bg-booking text-on-brand'
                : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
            )}
          >
            Đánh giá cụm sân
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('PRODUCT')
              setPage(1)
            }}
            className={cn(
              'h-11 cursor-pointer rounded-md px-4 text-label font-bold',
              tab === 'PRODUCT'
                ? 'bg-shop text-on-brand'
                : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
            )}
          >
            Đánh giá sản phẩm Shop
          </button>

          <select
            aria-label="Lọc theo số sao"
            value={ratingFilter}
            onChange={(e) => {
              setRatingFilter(e.target.value)
              setPage(1)
            }}
            className="h-11 w-full rounded-md border border-outline bg-surface px-3 text-body text-primary sm:w-auto"
          >
            <option value="">Tất cả số sao</option>
            {[5, 4, 3, 2, 1].map((star) => (
              <option key={star} value={String(star)}>
                {star} sao
              </option>
            ))}
          </select>

          <label className="flex h-11 cursor-pointer items-center gap-2 rounded-md border border-outline bg-surface px-3 text-micro font-bold text-primary">
            <input
              type="checkbox"
              checked={unrepliedOnly}
              onChange={(e) => {
                setUnrepliedOnly(e.target.checked)
                setPage(1)
              }}
              className="h-4 w-4"
            />
            <span>Chưa phản hồi</span>
          </label>
        </div>
      </section>

      {tab === 'VENUE' && venuesQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : tab === 'PRODUCT' && (shopQuery.isLoading || productsQuery.isLoading) ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : !hasSelection ? (
        <EmptyState
          title={tab === 'VENUE' ? 'Chưa có cụm sân nào' : 'Chưa có sản phẩm nào'}
          description={
            tab === 'VENUE'
              ? 'Hãy tạo cụm sân trước để nhận đánh giá từ khách hàng.'
              : 'Hãy tạo gian hàng và đăng sản phẩm để xem đánh giá từ khách hàng.'
          }
          action={
            <Link href={tab === 'VENUE' ? '/partner/venues' : '/partner/shop'}>
              <Button variant={tab === 'VENUE' ? 'booking' : 'shop'}>
                {tab === 'VENUE' ? 'Đi tới Cụm sân' : 'Đi tới Gian hàng'}
              </Button>
            </Link>
          }
        />
      ) : reviewsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : reviewsQuery.isError ? (
        <EmptyState
          title="Không thể tải đánh giá"
          description={getApiErrorMessage(reviewsQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button
              variant={tab === 'VENUE' ? 'booking' : 'shop'}
              onClick={() => void reviewsQuery.refetch()}
            >
              Thử lại
            </Button>
          }
        />
      ) : reviews.length === 0 ? (
        <EmptyState
          title="Chưa có đánh giá nào"
          description={
            tab === 'VENUE'
              ? 'Cụm sân này chưa nhận được đánh giá từ khách hàng.'
              : 'Sản phẩm này chưa nhận được đánh giá từ khách hàng.'
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          {reviews.map((rev) => (
            <article key={rev.id} className="flex flex-col gap-3 rounded-lg bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-body-bold font-bold text-primary">
                  {rev.user?.fullName ?? `Khách #${rev.userId}`}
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

              {rev.mediaUrls && rev.mediaUrls.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {rev.mediaUrls.map((url, idx) => (
                    <a
                      key={`${url}-${idx}`}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="relative h-16 w-16 overflow-hidden rounded-md border border-outline bg-surface-subtle"
                    >
                      <Image
                        src={url}
                        alt={`Ảnh đánh giá ${idx + 1}`}
                        fill
                        unoptimized
                        className="object-cover"
                      />
                    </a>
                  ))}
                </div>
              ) : null}

              {rev.partnerReply ? (
                <div className="rounded-md bg-surface-subtle p-3 text-micro">
                  <p className="font-bold text-booking">Phản hồi của bạn</p>
                  <p className="mt-1 text-primary">{rev.partnerReply}</p>
                </div>
              ) : (
                <div>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setReplyTarget(rev)
                      setReplyText('')
                    }}
                    leftIcon={<MessageSquareReply className="h-4 w-4" strokeWidth={1.75} />}
                  >
                    Phản hồi
                  </Button>
                </div>
              )}
            </article>
          ))}

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </div>
      )}

      <Modal
        open={Boolean(replyTarget)}
        onClose={() => setReplyTarget(null)}
        title="Phản hồi đánh giá khách hàng"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (replyText.trim().length < 2) {
              showToast('Nội dung phản hồi tối thiểu 2 ký tự', 'error')
              return
            }
            replyMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <Textarea
            label="Nội dung phản hồi"
            rows={3}
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Cảm ơn bạn đã ủng hộ..."
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setReplyTarget(null)}>
              Hủy
            </Button>
            <Button type="submit" variant="booking" disabled={replyMutation.isPending}>
              {replyMutation.isPending ? 'Đang gửi...' : 'Gửi phản hồi'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
