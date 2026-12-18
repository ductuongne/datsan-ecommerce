'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Badge,
  Button,
  EmptyState,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { formatDateTimeVi } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import { listReviews, toggleReviewVisibility } from '../services/review.service'

export function AdminReviewsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [page, setPage] = useState(1)

  const reviewsQuery = useQuery({
    queryKey: ['admin', 'reviews', page],
    queryFn: () => listReviews({ includeHidden: true, page, limit: 15 }),
  })

  const toggleMutation = useMutation({
    mutationFn: ({ id, isHidden }: { id: number; isHidden: boolean }) =>
      toggleReviewVisibility(id, isHidden),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'reviews'] })
      showToast('Đã cập nhật hiển thị đánh giá', 'success')
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể cập nhật đánh giá'
      showToast(msg, 'error')
    },
  })

  const reviews = reviewsQuery.data?.data ?? []
  const meta = reviewsQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-lg bg-surface p-6">
        <h1 className="text-h2 font-bold text-primary">Kiểm duyệt đánh giá</h1>
        <p className="mt-1 text-micro text-secondary">
          Ẩn hoặc khôi phục các đánh giá vi phạm tiêu chuẩn cộng đồng.
        </p>
      </section>

      {reviewsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : reviews.length === 0 ? (
        <EmptyState title="Chưa có đánh giá nào" description="Hệ thống chưa ghi nhận đánh giá." />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Người dùng</TableHeaderCell>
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
                  <TableCell className="font-mono font-bold">{r.rating}/5</TableCell>
                  <TableCell className="max-w-xs truncate">{r.content}</TableCell>
                  <TableCell>
                    <Badge variant={r.isHidden ? 'error' : 'success'}>
                      {r.isHidden ? 'Đã ẩn' : 'Hiển thị'}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono tabular-nums text-secondary">
                    {formatDateTimeVi(r.createdAt)}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant={r.isHidden ? 'booking' : 'danger'}
                      disabled={toggleMutation.isPending}
                      onClick={() => toggleMutation.mutate({ id: r.id, isHidden: !r.isHidden })}
                    >
                      {r.isHidden ? 'Hiển thị lại' : 'Ẩn đánh giá'}
                    </Button>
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
    </div>
  )
}
