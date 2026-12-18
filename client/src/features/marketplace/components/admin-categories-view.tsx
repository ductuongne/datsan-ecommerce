'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import {
  Badge,
  Button,
  ConfirmDialog,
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
import { ApiClientError } from '@/lib/api'
import { useToast } from '@/providers/toast-provider'
import { createCategory, deleteCategory, listCategories } from '../services/category.service'
import type { CategoryItem } from '@/types/shop'

export function AdminCategoriesView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [modalOpen, setModalOpen] = useState(false)
  const [name, setName] = useState('')
  const [parentId, setParentId] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<CategoryItem | null>(null)

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: () => listCategories(true),
  })

  const createMutation = useMutation({
    mutationFn: () =>
      createCategory({
        name: name.trim(),
        parentId: parentId ? Number(parentId) : null,
        isVisible: true,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] })
      setModalOpen(false)
      setName('')
      setParentId('')
      showToast('Đã tạo danh mục mới', 'success')
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể tạo danh mục'
      showToast(msg, 'error')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteCategory,
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] })
      showToast('Đã xóa danh mục', 'success')
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể xóa danh mục'
      showToast(msg, 'error')
    },
  })

  const categories = categoriesQuery.data ?? []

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
          onClick={() => setModalOpen(true)}
          leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
        >
          Thêm danh mục
        </Button>
      </section>

      {categoriesQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : (
        <section className="rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>ID</TableHeaderCell>
                <TableHeaderCell>Tên danh mục</TableHeaderCell>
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
                  <TableCell className="font-mono text-secondary">{c.slug}</TableCell>
                  <TableCell>
                    <Badge variant={c.isVisible ? 'success' : 'neutral'}>
                      {c.isVisible ? 'Hiển thị' : 'Ẩn'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="danger"
                      onClick={() => setDeleteTarget(c)}
                      leftIcon={<Trash2 className="h-4 w-4" strokeWidth={1.75} />}
                    >
                      Xóa
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Thêm danh mục mới">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createMutation.mutate()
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
              ...categories.map((c) => ({ value: String(c.id), label: c.name })),
            ]}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="booking" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Đang tạo...' : 'Tạo danh mục'}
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
        isSubmitting={deleteMutation.isPending}
      />
    </div>
  )
}
