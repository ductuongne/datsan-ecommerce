'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { useToast } from '@/providers/toast-provider'
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from '../services/category.service'
import type { CategoryItem } from '@/types/shop'

export function AdminCategoriesView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<CategoryItem | null>(null)
  const [name, setName] = useState('')
  const [parentId, setParentId] = useState('')
  const [iconUrl, setIconUrl] = useState('')
  const [isVisible, setIsVisible] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState<CategoryItem | null>(null)

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: () => listCategories({ includeHidden: true }),
  })

  const openCreate = () => {
    setEditing(null)
    setName('')
    setParentId('')
    setIconUrl('')
    setIsVisible(true)
    setModalOpen(true)
  }

  const openEdit = (category: CategoryItem) => {
    setEditing(category)
    setName(category.name)
    setParentId(category.parentId ? String(category.parentId) : '')
    setIconUrl(category.iconUrl ?? '')
    setIsVisible(category.isVisible)
    setModalOpen(true)
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        parentId: parentId ? Number(parentId) : null,
        iconUrl: iconUrl.trim() || null,
        isVisible,
      }
      if (editing) {
        return updateCategory(editing.id, payload)
      }
      return createCategory(payload)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] })
      void queryClient.invalidateQueries({ queryKey: ['marketplace', 'categories'] })
      setModalOpen(false)
      setEditing(null)
      setName('')
      setParentId('')
      setIconUrl('')
      setIsVisible(true)
      showToast(editing ? 'Đã cập nhật danh mục' : 'Đã tạo danh mục mới', 'success')
    },
    onError: (err) => {
      showToast(
        getApiErrorMessage(err, editing ? 'Không thể cập nhật danh mục' : 'Không thể tạo danh mục'),
        'error',
      )
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteCategory,
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] })
      void queryClient.invalidateQueries({ queryKey: ['marketplace', 'categories'] })
      showToast('Đã xóa danh mục', 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể xóa danh mục'), 'error')
    },
  })

  const categories = categoriesQuery.data ?? []
  const parentNameMap = new Map(categories.map((c) => [c.id, c.name]))
  const parentOptions = categories.filter((c) => !editing || c.id !== editing.id)

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Quản lý danh mục sản phẩm</h1>
          <p className="mt-1 text-micro text-secondary">
            Cấu trúc danh mục cha - con cho sàn dụng cụ thể thao.
          </p>
        </div>
        <Button
          variant="booking"
          onClick={openCreate}
          leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
        >
          Thêm danh mục
        </Button>
      </section>

      {categoriesQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : categoriesQuery.isError ? (
        <EmptyState
          title="Không thể tải danh mục"
          description={getApiErrorMessage(categoriesQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="booking" onClick={() => void categoriesQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : categories.length === 0 ? (
        <EmptyState
          title="Chưa có danh mục nào"
          description="Hãy thêm danh mục đầu tiên cho sàn dụng cụ thể thao."
        />
      ) : (
        <section className="rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>ID</TableHeaderCell>
                <TableHeaderCell>Tên danh mục</TableHeaderCell>
                <TableHeaderCell>Danh mục cha</TableHeaderCell>
                <TableHeaderCell>Slug</TableHeaderCell>
                <TableHeaderCell>Hiển thị</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {categories.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-mono font-bold tabular-nums">#{c.id}</TableCell>
                  <TableCell className="font-bold text-primary">{c.name}</TableCell>
                  <TableCell className="text-micro text-secondary">
                    {c.parentId ? (parentNameMap.get(c.parentId) ?? `#${c.parentId}`) : 'Danh mục gốc'}
                  </TableCell>
                  <TableCell className="font-mono text-secondary">{c.slug}</TableCell>
                  <TableCell>
                    <Badge variant={c.isVisible ? 'success' : 'neutral'}>
                      {c.isVisible ? 'Hiển thị' : 'Ẩn'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        onClick={() => openEdit(c)}
                        leftIcon={<Pencil className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Sửa
                      </Button>
                      <Button
                        variant="danger"
                        onClick={() => setDeleteTarget(c)}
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
        </section>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false)
          setEditing(null)
        }}
        title={editing ? 'Chỉnh sửa danh mục' : 'Thêm danh mục mới'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            saveMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <Input
            label="Tên danh mục"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Select
            label="Danh mục cha (tùy chọn)"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            options={[
              { value: '', label: 'Danh mục gốc' },
              ...parentOptions.map((c) => ({ value: String(c.id), label: c.name })),
            ]}
          />
          <Input
            label="URL biểu tượng (tùy chọn)"
            value={iconUrl}
            onChange={(e) => setIconUrl(e.target.value)}
            placeholder="https://... hoặc /icons/..."
          />
          <label className="flex cursor-pointer items-center gap-2 text-micro text-primary">
            <input
              type="checkbox"
              checked={isVisible}
              onChange={(e) => setIsVisible(e.target.checked)}
              className="h-4 w-4"
            />
            <span>Hiển thị danh mục trên cửa hàng</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setModalOpen(false)
                setEditing(null)
              }}
            >
              Hủy
            </Button>
            <Button type="submit" variant="booking" disabled={saveMutation.isPending}>
              {saveMutation.isPending
                ? 'Đang lưu...'
                : editing
                  ? 'Lưu thay đổi'
                  : 'Tạo danh mục'}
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
        title="Xóa danh mục"
        message={`Xác nhận xóa danh mục "${deleteTarget?.name ?? ''}"?`}
        confirmText="Xóa"
        confirmVariant="danger"
        isSubmitting={deleteMutation.isPending}
      />
    </div>
  )
}
