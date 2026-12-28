'use client'

import { useState } from 'react'
import Image from 'next/image'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatDateTimeVi } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import { listReviews, toggleReviewVisibility } from '../services/review.service'
import type { ReviewItem } from '@/types/promo'

export function AdminReviewsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [ratingFilter, setRatingFilter] = useState('')
  const [hiddenFilter, setHiddenFilter] = useState<'' | 'true' | 'false'>('')
  const [page, setPage] = useState(1)
  const [hideTarget, setHideTarget] = useState<ReviewItem | null>(null)
  const [hideReason, setHideReason] = useState('')

  const reviewsQuery = useQuery({
    queryKey: ['admin', 'reviews', ratingFilter, hiddenFilter, page],
    queryFn: () =>
      listReviews({
        includeHidden: true,
        rating: ratingFilter ? Number(ratingFilter) : undefined,
        isHidden: hiddenFilter === '' ? undefined : hiddenFilter === 'true',
        page,
        limit: 15,
      }),
  })

  const toggleMutation = useMutation({
    mutationFn: ({
      id,
      isHidden,
      reason,
    }: {
      id: number
      isHidden: boolean
      reason?: string
    }) => toggleReviewVisibility(id, isHidden, reason),
    onSuccess: () => {
      setHideTarget(null)
      setHideReason('')
      void queryClient.invalidateQueries({ queryKey: ['admin', 'reviews'] })
      showToast('Đã cập nhật hiển thị đánh giá', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể cập nhật đánh giá')
      showToast(msg, 'error')
    },
  })

  const reviews = reviewsQuery.data?.data ?? []
  const meta = reviewsQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary md:text-h1">Kiểm duyệt đánh giá</h1>
          <p className="mt-1 text-micro text-secondary">
            Ẩn hoặc khôi phục các đánh giá vi phạm tiêu chuẩn cộng đồng.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-lg">
          <select
            aria-label="Lọc số sao"
            value={ratingFilter}
            onChange={(e) => {
              setRatingFilter(e.target.value)
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả số sao</option>
            {[5, 4, 3, 2, 1].map((star) => (
              <option key={star} value={String(star)}>
                {star} sao
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc trạng thái hiển thị"
            value={hiddenFilter}
            onChange={(e) => {
              setHiddenFilter(e.target.value as '' | 'true' | 'false')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="false">Đang hiển thị</option>
            <option value="true">Đã ẩn</option>
          </select>
        </div>
      </section>

      {reviewsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : reviewsQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách đánh giá"
          description={getApiErrorMessage(reviewsQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="booking" onClick={() => void reviewsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : reviews.length === 0 ? (
        <EmptyState title="Chưa có đánh giá nào" description="Không có đánh giá khớp bộ lọc." />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Người dùng</TableHeaderCell>
                <TableHeaderCell>Đối tượng</TableHeaderCell>
                <TableHeaderCell>Sao</TableHeaderCell>
                <TableHeaderCell>Nội dung</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thời gian</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {reviews.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.user?.fullName ?? `#${r.userId}`}</TableCell>
                  <TableCell>
                    {r.venue ? (
                      <div className="flex flex-col gap-1">
                        <Badge variant="success">Sân</Badge>
                        <span className="text-micro font-bold text-primary">{r.venue.name}</span>
                      </div>
                    ) : r.product ? (
                      <div className="flex flex-col gap-1">
                        <Badge variant="shop">Sản phẩm</Badge>
                        <span className="text-micro font-bold text-primary">{r.product.name}</span>
                        {r.product.shop?.name ? (
                          <span className="text-micro text-secondary">{r.product.shop.name}</span>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-micro text-secondary">Không xác định</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono font-bold">
                    {r.rating}/5
                  </TableCell>
                  <TableCell className="max-w-xs">
                    <p className="line-clamp-2 text-micro text-primary">{r.content}</p>
                    {r.partnerReply ? (
                      <p className="mt-1 line-clamp-1 text-micro text-booking">
                        Phản hồi: {r.partnerReply}
                      </p>
                    ) : null}
                    {r.mediaUrls && r.mediaUrls.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {r.mediaUrls.slice(0, 3).map((url, idx) => (
                          <a
                            key={`${url}-${idx}`}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="relative inline-block h-10 w-10 overflow-hidden rounded-sm border border-outline bg-surface-subtle"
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
                  </TableCell>
                  <TableCell>
                    <Badge variant={r.isHidden ? 'error' : 'success'}>
                      {r.isHidden ? 'Đã ẩn' : 'Hiển thị'}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums text-secondary">
                    {formatDateTimeVi(r.createdAt)}
                  </TableCell>
                  <TableCell>
                    {r.isHidden ? (
                      <Button
                        variant="booking"
                        disabled={toggleMutation.isPending}
                        onClick={() => toggleMutation.mutate({ id: r.id, isHidden: false })}
                      >
                        Hiển thị lại
                      </Button>
                    ) : (
                      <Button
                        variant="danger"
                        disabled={toggleMutation.isPending}
                        onClick={() => {
                          setHideTarget(r)
                          setHideReason('')
                        }}
                      >
                        Ẩn đánh giá
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </section>
      )}

      <Modal
        open={Boolean(hideTarget)}
        onClose={() => {
          setHideTarget(null)
          setHideReason('')
        }}
        title={`Ẩn đánh giá #${hideTarget?.id ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!hideTarget) return
            toggleMutation.mutate({
              id: hideTarget.id,
              isHidden: true,
              reason: hideReason.trim() || undefined,
            })
          }}
          className="flex flex-col gap-4"
        >
          <Textarea
            label="Lý do ẩn đánh giá (tùy chọn)"
            rows={3}
            value={hideReason}
            onChange={(e) => setHideReason(e.target.value)}
            placeholder="Nhập lý do vi phạm tiêu chuẩn cộng đồng..."
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setHideTarget(null)
                setHideReason('')
              }}
            >
              Hủy
            </Button>
            <Button type="submit" variant="danger" disabled={toggleMutation.isPending}>
              {toggleMutation.isPending ? 'Đang xử lý...' : 'Xác nhận ẩn'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
