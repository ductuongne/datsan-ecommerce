'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import {
  Button,
  ConfirmDialog,
  EmptyState,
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
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { useDebounce } from '@/hooks/use-debounce'
import { useToast } from '@/providers/toast-provider'
import { deleteProduct, listProducts, updateProduct } from '../services/product.service'
import type { ProductBusinessType, ProductItem, ProductStatus } from '@/types/shop'

export function AdminProductsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [statusFilter, setStatusFilter] = useState<ProductStatus | ''>('')
  const [businessTypeFilter, setBusinessTypeFilter] = useState<ProductBusinessType | ''>('')
  const [deleteTarget, setDeleteTarget] = useState<ProductItem | null>(null)
  const [page, setPage] = useState(1)

  const productsQuery = useQuery({
    queryKey: ['admin', 'products', debouncedSearch, statusFilter, businessTypeFilter, page],
    queryFn: () =>
      listProducts({
        includeAll: true,
        search: debouncedSearch || undefined,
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
    mutationFn: (id: number) => deleteProduct(id),
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'products'] })
      showToast('Đã xóa sản phẩm', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể xóa sản phẩm')
      showToast(msg, 'error')
    },
  })

  const products = productsQuery.data?.data ?? []
  const meta = productsQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Kiểm duyệt sản phẩm toàn sàn</h1>
          <p className="mt-1 text-micro text-secondary">
            Tìm kiếm, lọc và ẩn/hiện hoặc xóa các sản phẩm vi phạm quy chuẩn.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            aria-label="Tìm sản phẩm"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm tên sản phẩm..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />
          <Select
            aria-label="Lọc trạng thái sản phẩm"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as ProductStatus | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả trạng thái' },
              { value: 'ACTIVE', label: 'Đang bán' },
              { value: 'OUT_OF_STOCK', label: 'Hết hàng' },
              { value: 'HIDDEN', label: 'Đang ẩn' },
            ]}
          />
          <Select
            aria-label="Lọc hình thức kinh doanh"
            value={businessTypeFilter}
            onChange={(e) => {
              setBusinessTypeFilter(e.target.value as ProductBusinessType | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả hình thức' },
              { value: 'SALE_ONLY', label: 'Chỉ bán' },
              { value: 'RENTAL_ONLY', label: 'Chỉ cho thuê' },
              { value: 'BOTH', label: 'Bán & Cho thuê' },
            ]}
          />
        </div>
      </section>

      {productsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : productsQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách sản phẩm"
          description={getApiErrorMessage(productsQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="shop" onClick={() => void productsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : products.length === 0 ? (
        <EmptyState title="Không có sản phẩm nào" description="Không có sản phẩm khớp bộ lọc." />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Sản phẩm</TableHeaderCell>
                <TableHeaderCell>Shop</TableHeaderCell>
                <TableHeaderCell>Giá bán</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {products.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-bold text-primary">{p.name}</TableCell>
                  <TableCell>{p.shop?.name ?? `Shop #${p.shopId}`}</TableCell>
                  <TableCell className="font-mono font-bold tabular-nums text-shop">
                    {formatVnd(p.salePrice)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge domain="product" status={p.status} />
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
        message={`Xác nhận xóa sản phẩm "${deleteTarget?.name ?? ''}"?`}
        confirmText="Xóa"
        confirmVariant="danger"
        isSubmitting={deleteMutation.isPending}
      />
    </div>
  )
}
