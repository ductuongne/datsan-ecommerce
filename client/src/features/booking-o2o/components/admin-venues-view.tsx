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
import { useToast } from '@/providers/toast-provider'
import { listVenues, updateVenueStatus } from '../services/venue.service'
import type { VenueStatus } from '@/types/booking'

export function AdminVenuesView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [statusFilter, setStatusFilter] = useState<VenueStatus | ''>('')
  const [page, setPage] = useState(1)

  const venuesQuery = useQuery({
    queryKey: ['admin', 'venues', statusFilter, page],
    queryFn: () =>
      listVenues({
        includeAll: true,
        status: statusFilter || undefined,
        page,
        limit: 15,
      }),
  })

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: number
      status: 'ACTIVE' | 'SUSPENDED' | 'REJECTED'
    }) => updateVenueStatus(id, { status }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'venues'] })
      showToast('Đã cập nhật trạng thái cụm sân', 'success')
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể cập nhật cụm sân'
      showToast(msg, 'error')
    },
  })

  const venues = venuesQuery.data?.data ?? []
  const meta = venuesQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Kiểm duyệt cụm sân</h1>
          <p className="mt-1 text-micro text-secondary">
            Duyệt, tạm ngưng hoặc từ chối cụm sân đăng ký mới trên hệ thống.
          </p>
        </div>

        <select
          aria-label="Lọc trạng thái cụm sân"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as VenueStatus | '')
            setPage(1)
          }}
          className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="PENDING">PENDING</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="SUSPENDED">SUSPENDED</option>
          <option value="REJECTED">REJECTED</option>
        </select>
      </section>

      {venuesQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : venues.length === 0 ? (
        <EmptyState title="Không có cụm sân nào" description="Không có cụm sân khớp bộ lọc." />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Cụm sân</TableHeaderCell>
                <TableHeaderCell>Khu vực</TableHeaderCell>
                <TableHeaderCell>Chủ sân</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {venues.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="font-bold text-primary">{v.name}</TableCell>
                  <TableCell>
                    {v.district}, {v.province}
                  </TableCell>
                  <TableCell>{v.owner.fullName}</TableCell>
                  <TableCell>
                    <Badge variant={v.status === 'ACTIVE' ? 'success' : 'neutral'}>
                      {v.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      {v.status !== 'ACTIVE' ? (
                        <Button
                          variant="booking"
                          disabled={statusMutation.isPending}
                          onClick={() => statusMutation.mutate({ id: v.id, status: 'ACTIVE' })}
                        >
                          Duyệt
                        </Button>
                      ) : null}
                      {v.status === 'ACTIVE' ? (
                        <Button
                          variant="danger"
                          disabled={statusMutation.isPending}
                          onClick={() => statusMutation.mutate({ id: v.id, status: 'SUSPENDED' })}
                        >
                          Tạm ngưng
                        </Button>
                      ) : null}
                      {v.status === 'PENDING' ? (
                        <Button
                          variant="secondary"
                          disabled={statusMutation.isPending}
                          onClick={() => statusMutation.mutate({ id: v.id, status: 'REJECTED' })}
                        >
                          Từ chối
                        </Button>
                      ) : null}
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
    </div>
  )
}
