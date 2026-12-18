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
import { formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import { listProducts, updateProduct } from '../services/product.service'
import type { ProductStatus } from '@/types/shop'

export function AdminProductsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const productsQuery = useQuery({
    queryKey: ['admin', 'products', search, page],
    queryFn: () =>
      listProducts({
        includeAll: true,
        search: search.trim() || undefined,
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
      const msg = err instanceof ApiClientError ? err.message : 'Không thể cập nhật sản phẩm'
      showToast(msg, 'error')
    },
  })

  const products = productsQuery.data?.data ?? []
  const meta = productsQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Kiểm duyệt sản phẩm toàn sàn</h1>
          <p className="mt-1 text-micro text-secondary">
            Theo dõi và ẩn/hiện các sản phẩm vi phạm quy chuẩn.
          </p>
        </div>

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
                    <Badge variant={p.status === 'ACTIVE' ? 'success' : 'neutral'}>
                      {p.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant={p.status === 'HIDDEN' ? 'booking' : 'danger'}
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
