'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2, Upload } from 'lucide-react'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Pagination,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
} from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { uploadMediaFile } from '@/lib/upload'
import { SPORT_OPTIONS } from '@/features/booking-o2o/schemas/booking.schema'
import { useToast } from '@/providers/toast-provider'
import {
  createArticle,
  deleteArticle,
  listArticles,
  updateArticleStatus,
} from '../services/seo-article.service'
import type { ArticleStatus, SeoArticleItem } from '@/types/analytics'
import type { SportType } from '@/types/booking'

export function AdminBlogView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [page, setPage] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<SeoArticleItem | null>(null)

  const [title, setTitle] = useState('')
  const [targetDistrict, setTargetDistrict] = useState('')
  const [sportType, setSportType] = useState<SportType | ''>('')
  const [content, setContent] = useState('')
  const [thumbnailUrl, setThumbnailUrl] = useState('/images/hero-sports.png')
  const [status, setStatus] = useState<ArticleStatus>('PUBLISHED')
  const [uploading, setUploading] = useState(false)

  const articlesQuery = useQuery({
    queryKey: ['admin', 'articles', page],
    queryFn: () => listArticles({ includeAll: true, page, limit: 15 }),
  })

  const createMutation = useMutation({
    mutationFn: () =>
      createArticle({
        title: title.trim(),
        targetDistrict: targetDistrict.trim(),
        sportType: sportType || null,
        content: content.trim(),
        thumbnailUrl,
        status,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'articles'] })
      setModalOpen(false)
      setTitle('')
      setTargetDistrict('')
      setContent('')
      showToast('Đã tạo bài viết SEO mới', 'success')
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể tạo bài viết'
      showToast(msg, 'error')
    },
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: number; nextStatus: ArticleStatus }) =>
      updateArticleStatus(id, nextStatus),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'articles'] })
      showToast('Đã cập nhật trạng thái bài viết', 'success')
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError ? err.message : 'Thao tác thất bại'
      showToast(msg, 'error')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteArticle,
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'articles'] })
      showToast('Đã xóa bài viết', 'success')
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError ? err.message : 'Thao tác thất bại'
      showToast(msg, 'error')
    },
  })

  const handleUploadThumb = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const res = await uploadMediaFile(file, 'articles')
      setThumbnailUrl(res.url)
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Tải ảnh thất bại'
      showToast(msg, 'error')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const articles = articlesQuery.data?.data ?? []
  const meta = articlesQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Quản lý bài viết SEO / Blog</h1>
          <p className="mt-1 text-micro text-secondary">
            Xuất bản cẩm nang thể thao và bài viết tối ưu tìm kiếm theo khu vực.
          </p>
        </div>
        <Button
          variant="booking"
          onClick={() => setModalOpen(true)}
          leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
        >
          Viết bài mới
        </Button>
      </section>

      {articlesQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : articles.length === 0 ? (
        <EmptyState title="Chưa có bài viết nào" description="Tạo bài viết đầu tiên." />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Tiêu đề</TableHeaderCell>
                <TableHeaderCell>Khu vực</TableHeaderCell>
                <TableHeaderCell>Lượt xem</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {articles.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-bold text-primary">{a.title}</TableCell>
                  <TableCell>{a.targetDistrict}</TableCell>
                  <TableCell className="font-mono tabular-nums">{a.viewCount}</TableCell>
                  <TableCell>
                    <Badge variant={a.status === 'PUBLISHED' ? 'success' : 'neutral'}>
                      {a.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      {a.status !== 'PUBLISHED' ? (
                        <Button
                          variant="booking"
                          onClick={() =>
                            statusMutation.mutate({ id: a.id, nextStatus: 'PUBLISHED' })
                          }
                        >
                          Xuất bản
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          onClick={() =>
                            statusMutation.mutate({ id: a.id, nextStatus: 'ARCHIVED' })
                          }
                        >
                          Lưu trữ
                        </Button>
                      )}
                      <Button
                        variant="danger"
                        onClick={() => setDeleteTarget(a)}
                        leftIcon={<Trash2 className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Xóa
                      </Button>
                    </div>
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
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Tạo bài viết SEO mới"
        maxWidthClassName="max-w-3xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <Input
            label="Tiêu đề bài viết"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Quận / Huyện mục tiêu"
              value={targetDistrict}
              onChange={(e) => setTargetDistrict(e.target.value)}
              placeholder="Ví dụ: Quận 7"
              required
            />
            <Select
              label="Bộ môn"
              value={sportType}
              onChange={(e) => setSportType(e.target.value as SportType | '')}
              options={[
                { value: '', label: 'Tất cả môn' },
                ...SPORT_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
              ]}
            />
            <Select
              label="Trạng thái"
              value={status}
              onChange={(e) => setStatus(e.target.value as ArticleStatus)}
              options={[
                { value: 'PUBLISHED', label: 'Xuất bản ngay' },
                { value: 'DRAFT', label: 'Bản nháp' },
              ]}
            />
          </div>

          <Textarea
            label="Nội dung (Markdown)"
            rows={6}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
          />

          <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-md bg-surface-muted px-3 py-2 text-label font-bold text-primary hover:bg-surface-muted-hover">
            <Upload className="h-4 w-4" strokeWidth={1.75} />
            <span>{uploading ? 'Đang tải...' : 'Tải ảnh bìa bài viết'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploading}
              onChange={(e) => void handleUploadThumb(e)}
            />
          </label>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="booking" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Đang lưu...' : 'Lưu bài viết'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
        }}
        title="Xóa bài viết"
        message={`Xác nhận xóa bài viết "${deleteTarget?.title ?? ''}"?`}
        confirmText="Xóa"
        isSubmitting={deleteMutation.isPending}
      />
    </div>
  )
}
