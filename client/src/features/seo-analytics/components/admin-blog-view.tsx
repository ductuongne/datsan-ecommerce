'use client'

import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  MediaUploadButton,
  Modal,
  Pagination,
  Select,
  Skeleton,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { useDebounce } from '@/hooks/use-debounce'
import { SPORT_OPTIONS } from '@/features/booking-o2o/schemas/booking.schema'
import { useToast } from '@/providers/toast-provider'
import {
  createArticle,
  deleteArticle,
  getArticleById,
  listArticles,
  updateArticle,
  updateArticleStatus,
} from '../services/seo-article.service'
import type { ArticleStatus, SeoArticleItem } from '@/types/analytics'
import type { SportType } from '@/types/booking'

const DEFAULT_ARTICLE_THUMB = '/images/hero-sports.png'

export function AdminBlogView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [statusFilter, setStatusFilter] = useState<ArticleStatus | ''>('')
  const [page, setPage] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<SeoArticleItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SeoArticleItem | null>(null)

  const [title, setTitle] = useState('')
  const [targetDistrict, setTargetDistrict] = useState('')
  const [sportType, setSportType] = useState<SportType | ''>('')
  const [content, setContent] = useState('')
  const [thumbnailUrl, setThumbnailUrl] = useState(DEFAULT_ARTICLE_THUMB)
  const [status, setStatus] = useState<ArticleStatus>('PUBLISHED')
  const [metaTitle, setMetaTitle] = useState('')
  const [metaDescription, setMetaDescription] = useState('')
  const [metaKeywords, setMetaKeywords] = useState('')
  const [loadingDetail, setLoadingDetail] = useState(false)
  const editRequestIdRef = useRef(0)

  const resetForm = () => {
    editRequestIdRef.current += 1
    setEditing(null)
    setTitle('')
    setTargetDistrict('')
    setSportType('')
    setContent('')
    setThumbnailUrl(DEFAULT_ARTICLE_THUMB)
    setStatus('PUBLISHED')
    setMetaTitle('')
    setMetaDescription('')
    setMetaKeywords('')
    setLoadingDetail(false)
  }

  const openCreate = () => {
    resetForm()
    setModalOpen(true)
  }

  const openEdit = async (article: SeoArticleItem) => {
    const reqId = ++editRequestIdRef.current
    setEditing(article)
    setTitle(article.title)
    setTargetDistrict(article.targetDistrict)
    setSportType(article.sportType ?? '')
    setContent(article.content ?? '')
    setThumbnailUrl(article.thumbnailUrl || DEFAULT_ARTICLE_THUMB)
    setStatus(article.status)
    setMetaTitle(article.seoMetadata?.metaTitle ?? '')
    setMetaDescription(article.seoMetadata?.metaDescription ?? '')
    setMetaKeywords((article.seoMetadata?.keywords ?? []).join(', '))
    setModalOpen(true)
    setLoadingDetail(true)
    try {
      const full = await getArticleById(article.id)
      if (reqId !== editRequestIdRef.current) return
      setContent(full.content ?? '')
      setMetaTitle(full.seoMetadata?.metaTitle ?? '')
      setMetaDescription(full.seoMetadata?.metaDescription ?? '')
      setMetaKeywords((full.seoMetadata?.keywords ?? []).join(', '))
    } catch (err) {
      if (reqId !== editRequestIdRef.current) return
      showToast(getApiErrorMessage(err, 'Không thể tải nội dung bài viết'), 'error')
      setModalOpen(false)
    } finally {
      if (reqId === editRequestIdRef.current) {
        setLoadingDetail(false)
      }
    }
  }

  const articlesQuery = useQuery({
    queryKey: ['admin', 'articles', debouncedSearch, statusFilter, page],
    queryFn: () =>
      listArticles({
        includeAll: true,
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
        page,
        limit: 15,
      }),
  })

  const saveMutation = useMutation({
    mutationFn: () => {
      const keywords = metaKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
      const seoMetadata =
        metaTitle.trim() || metaDescription.trim() || keywords.length > 0
          ? {
              ...(metaTitle.trim() ? { metaTitle: metaTitle.trim() } : {}),
              ...(metaDescription.trim() ? { metaDescription: metaDescription.trim() } : {}),
              ...(keywords.length > 0 ? { keywords } : {}),
            }
          : undefined
      const payload = {
        title: title.trim(),
        targetDistrict: targetDistrict.trim(),
        sportType: sportType || null,
        content: content.trim(),
        thumbnailUrl,
        status,
        ...(seoMetadata ? { seoMetadata } : {}),
      }
      if (editing) {
        return updateArticle(editing.id, payload)
      }
      return createArticle(payload)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'articles'] })
      setModalOpen(false)
      resetForm()
      showToast(editing ? 'Đã cập nhật bài viết SEO' : 'Đã tạo bài viết SEO mới', 'success')
    },
    onError: (err) => {
      showToast(
        getApiErrorMessage(err, editing ? 'Không thể cập nhật bài viết' : 'Không thể tạo bài viết'),
        'error',
      )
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
      showToast(getApiErrorMessage(err, 'Thao tác thất bại'), 'error')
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
      showToast(getApiErrorMessage(err, 'Thao tác thất bại'), 'error')
    },
  })

  const articles = articlesQuery.data?.data ?? []
  const meta = articlesQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary md:text-h1">Quản lý bài viết SEO / Blog</h1>
            <p className="mt-1 text-micro text-secondary">
              Xuất bản cẩm nang thể thao và bài viết tối ưu tìm kiếm theo khu vực.
            </p>
          </div>
          <Button
            variant="booking"
            onClick={openCreate}
            leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
          >
            Viết bài mới
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-lg">
          <input
            type="text"
            aria-label="Tìm bài viết theo tiêu đề hoặc khu vực"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm tiêu đề, khu vực..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />

          <select
            aria-label="Lọc trạng thái bài viết"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as ArticleStatus | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="DRAFT">DRAFT</option>
            <option value="PUBLISHED">PUBLISHED</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>
        </div>
      </section>

      {articlesQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : articlesQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách bài viết"
          description={getApiErrorMessage(articlesQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="booking" onClick={() => void articlesQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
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
                  <TableCell className="max-w-md font-bold text-primary">
                    <p className="line-clamp-2">{a.title}</p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{a.targetDistrict}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums">
                    {a.viewCount}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <StatusBadge domain="article" status={a.status} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <div className="flex items-center gap-2 whitespace-nowrap">
                      <Button
                        variant="secondary"
                        onClick={() => void openEdit(a)}
                        leftIcon={<Pencil className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Sửa
                      </Button>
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
        onClose={() => {
          setModalOpen(false)
          resetForm()
        }}
        title={editing ? 'Chỉnh sửa bài viết SEO' : 'Tạo bài viết SEO mới'}
        maxWidthClassName="max-w-3xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            saveMutation.mutate()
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
                ...(editing ? [{ value: 'ARCHIVED', label: 'Lưu trữ' }] : []),
              ]}
            />
          </div>

          <Textarea
            label="Nội dung (Markdown)"
            rows={6}
            value={content}
            disabled={loadingDetail}
            placeholder={loadingDetail ? 'Đang tải nội dung bài viết...' : undefined}
            onChange={(e) => setContent(e.target.value)}
            required
          />

          <div className="flex flex-wrap items-center gap-3">
            <MediaUploadButton
              folder="articles"
              label="Tải ảnh bìa bài viết"
              onUploaded={setThumbnailUrl}
            />
            <span className="truncate text-micro text-secondary">{thumbnailUrl}</span>
          </div>

          <div className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4">
            <p className="text-label font-bold text-primary">Tối ưu SEO (Meta)</p>
            <Input
              label="Meta Title"
              value={metaTitle}
              onChange={(e) => setMetaTitle(e.target.value)}
              placeholder="Tiêu đề hiển thị trên Google..."
            />
            <Textarea
              label="Meta Description"
              rows={2}
              value={metaDescription}
              onChange={(e) => setMetaDescription(e.target.value)}
              placeholder="Mô tả ngắn gọn chuẩn SEO (120-160 ký tự)..."
            />
            <Input
              label="Từ khóa SEO (cách nhau bởi dấu phẩy)"
              value={metaKeywords}
              onChange={(e) => setMetaKeywords(e.target.value)}
              placeholder="san cau long quan 7, dat san pickleball..."
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setModalOpen(false)
                resetForm()
              }}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="booking"
              disabled={saveMutation.isPending || loadingDetail}
            >
              {saveMutation.isPending
                ? 'Đang lưu...'
                : editing
                  ? 'Lưu thay đổi'
                  : 'Lưu bài viết'}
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
        confirmVariant="danger"
        isSubmitting={deleteMutation.isPending}
      />
    </div>
  )
}
