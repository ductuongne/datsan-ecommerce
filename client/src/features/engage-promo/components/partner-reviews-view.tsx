'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageSquareReply, Star } from 'lucide-react'
import { Button, EmptyState, Modal, Pagination, Skeleton, Textarea } from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { formatDateTimeVi } from '@/lib/format'
import { listMyVenues } from '@/features/booking-o2o/services/venue.service'
import { useToast } from '@/providers/toast-provider'
import { listReviews, replyReview } from '../services/review.service'
import type { ReviewItem } from '@/types/promo'

export function PartnerReviewsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [selectedVenueId, setSelectedVenueId] = useState<number>(0)
  const [page, setPage] = useState(1)
  const [replyTarget, setReplyTarget] = useState<ReviewItem | null>(null)
  const [replyText, setReplyText] = useState('')

  const venuesQuery = useQuery({
    queryKey: ['partner', 'venues', 'mine', 'reviews'],
    queryFn: () => listMyVenues({ page: 1, limit: 50 }),
  })

  const venues = venuesQuery.data?.data ?? []
  const activeVenueId = selectedVenueId || venues[0]?.id || 0

  const reviewsQuery = useQuery({
    queryKey: ['partner', 'reviews', activeVenueId, page],
    queryFn: () => listReviews({ venueId: activeVenueId, page, limit: 10 }),
    enabled: Boolean(activeVenueId),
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
      const msg = err instanceof ApiClientError ? err.message : 'Không thể gửi phản hồi'
      showToast(msg, 'error')
    },
  })

  const reviews = reviewsQuery.data?.data ?? []
  const meta = reviewsQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Đánh giá từ khách hàng</h1>
          <p className="mt-1 text-micro text-secondary">
            Xem và phản hồi đánh giá thực tế tại các cụm sân của bạn.
          </p>
        </div>

        <select
          aria-label="Chọn cụm sân"
          value={activeVenueId}
          onChange={(e) => {
            setSelectedVenueId(Number(e.target.value))
            setPage(1)
          }}
          className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
        >
          {venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </section>

      {reviewsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : reviews.length === 0 ? (
        <EmptyState
          title="Chưa có đánh giá nào"
          description="Cụm sân này chưa nhận được đánh giá từ khách hàng."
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
            if (replyText.trim().length < 2) return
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
