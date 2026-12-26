'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import {
  Badge,
  Button,
  ConfirmDialog,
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
import { getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import { BUSINESS_TYPE_LABELS } from '../schemas/shop.schema'
import { deleteProduct, listProducts, updateProduct } from '../services/product.service'
import type { ProductBusinessType, ProductItem, ProductStatus } from '@/types/shop'

export function AdminProductsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<ProductStatus | ''>('')
  const [businessTypeFilter, setBusinessTypeFilter] = useState<ProductBusinessType | ''>('')
  const [page, setPage] = useState(1)
  const [deleteTarget, setDeleteTarget] = useState<ProductItem | null>(null)

  const productsQuery = useQuery({
    queryKey: ['admin', 'products', search, statusFilter, businessTypeFilter, page],
    queryFn: () =>
      listProducts({
        includeAll: true,
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        businessType: businessTypeFilter || undefined,
        page,
        limit: 15,
      }),
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: ProductStatus }) =>
      updateProduct(id, { status }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'products'] })
      showToast('Đã cập nhật trạng thái sản phẩm', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể cập nhật sản phẩm')
      showToast(msg, 'error')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteProduct,
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'products'] })
      showToast('Đã xóa sản phẩm', 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể xóa sản phẩm'), 'error')
    },
  })

  const products = productsQuery.data?.data ?? []
  const meta = productsQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary md:text-h1">Kiểm duyệt sản phẩm toàn sàn</h1>
          <p className="mt-1 text-micro text-secondary">
            Theo dõi, ẩn/hiện hoặc xóa các sản phẩm vi phạm quy chuẩn.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm tên sản phẩm..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />

          <select
            aria-label="Lọc trạng thái sản phẩm"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as ProductStatus | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="OUT_OF_STOCK">OUT_OF_STOCK</option>
            <option value="HIDDEN">HIDDEN</option>
          </select>

          <select
            aria-label="Lọc loại hình kinh doanh"
            value={businessTypeFilter}
            onChange={(e) => {
              setBusinessTypeFilter(e.target.value as ProductBusinessType | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả loại hình</option>
            <option value="BOTH">Bán & Cho thuê</option>
            <option value="SALE_ONLY">Chỉ bán</option>
            <option value="RENTAL_ONLY">Chỉ cho thuê</option>
          </select>
        </div>
      </section>

      {productsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : products.length === 0 ? (
        <EmptyState title="Không có sản phẩm nào" description="Không có sản phẩm khớp bộ lọc." />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Sản phẩm</TableHeaderCell>
                <TableHeaderCell>Shop & Danh mục</TableHeaderCell>
                <TableHeaderCell>Loại hình</TableHeaderCell>
                <TableHeaderCell>Giá bán / Tồn</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {products.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <p className="font-bold text-primary">{p.name}</p>
                    <p className="text-micro text-secondary">{p.brandName}</p>
                  </TableCell>
                  <TableCell>
                    <p className="text-primary">{p.shop?.name ?? `Shop #${p.shopId}`}</p>
                    <p className="text-micro text-secondary">
                      {p.category?.name ?? `DM #${p.categoryId}`}
                    </p>
                  </TableCell>
                  <TableCell>
                    <Badge variant="neutral">{BUSINESS_TYPE_LABELS[p.businessType]}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums">
                    <p className="font-bold text-shop">{formatVnd(p.salePrice)}</p>
                    <p className="text-micro text-secondary">Tồn: {p.onlineStockQty}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant={p.status === 'ACTIVE' ? 'success' : p.status === 'HIDDEN' ? 'error' : 'neutral'}>
                      {p.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant={p.status === 'HIDDEN' ? 'booking' : 'secondary'}
                        disabled={statusMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({
                            id: p.id,
                            status: p.status === 'HIDDEN' ? 'ACTIVE' : 'HIDDEN',
                          })
                        }
                      >
                        {p.status === 'HIDDEN' ? 'Hiển thị lại' : 'Ẩn sản phẩm'}
                      </Button>
                      <Button
                        variant="danger"
                        onClick={() => setDeleteTarget(p)}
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
        }}
        title="Xóa sản phẩm"
        message={`Xác nhận xóa vĩnh viễn sản phẩm "${deleteTarget?.name ?? ''}"?`}
        confirmText="Xóa"
        confirmVariant="danger"
        isSubmitting={deleteMutation.isPending}
      />
    </div>
  )
}
