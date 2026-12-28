'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Button,
  EmptyState,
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
import { VIETNAM_PROVINCES } from '@/lib/geo'
import { useDebounce } from '@/hooks/use-debounce'
import { useToast } from '@/providers/toast-provider'
import { listVenues, updateVenueStatus } from '../services/venue.service'
import type { VenueStatus, VenueSummaryItem } from '@/types/booking'

export function AdminVenuesView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [province, setProvince] = useState('')
  const [statusFilter, setStatusFilter] = useState<VenueStatus | ''>('')
  const [page, setPage] = useState(1)
  const [reasonTarget, setReasonTarget] = useState<{
    venue: VenueSummaryItem
    status: 'SUSPENDED' | 'REJECTED'
  } | null>(null)
  const [reasonText, setReasonText] = useState('')

  const venuesQuery = useQuery({
    queryKey: ['admin', 'venues', debouncedSearch, province, statusFilter, page],
    queryFn: () =>
      listVenues({
        includeAll: true,
        search: debouncedSearch || undefined,
        province: province || undefined,
        status: statusFilter || undefined,
        page,
        limit: 15,
      }),
  })

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      status,
      reason,
    }: {
      id: number
      status: 'ACTIVE' | 'SUSPENDED' | 'REJECTED'
      reason?: string
    }) => updateVenueStatus(id, { status, ...(reason ? { reason } : {}) }),
    onSuccess: () => {
      setReasonTarget(null)
      setReasonText('')
      void queryClient.invalidateQueries({ queryKey: ['admin', 'venues'] })
      showToast('Đã cập nhật trạng thái cụm sân', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể cập nhật cụm sân')
      showToast(msg, 'error')
    },
  })

  const venues = venuesQuery.data?.data ?? []
  const meta = venuesQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Kiểm duyệt cụm sân</h1>
          <p className="mt-1 text-micro text-secondary">
            Tìm kiếm, duyệt, tạm ngưng hoặc từ chối cụm sân đăng ký mới trên hệ thống.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            aria-label="Tìm cụm sân"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm tên cụm sân, địa chỉ..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />
          <Select
            aria-label="Lọc tỉnh/thành phố"
            value={province}
            onChange={(e) => {
              setProvince(e.target.value)
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả tỉnh/thành' },
              ...VIETNAM_PROVINCES.map((p) => ({ value: p.name, label: p.name })),
            ]}
          />
          <Select
            aria-label="Lọc trạng thái cụm sân"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as VenueStatus | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả trạng thái' },
              { value: 'PENDING', label: 'Chờ duyệt' },
              { value: 'ACTIVE', label: 'Đang hoạt động' },
              { value: 'SUSPENDED', label: 'Tạm ngưng' },
              { value: 'REJECTED', label: 'Từ chối' },
            ]}
          />
        </div>
      </section>

      {venuesQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : venuesQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách cụm sân"
          description={getApiErrorMessage(venuesQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="booking" onClick={() => void venuesQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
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
                <TableHeaderCell>Hoa hồng</TableHeaderCell>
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
                  <TableCell className="font-mono font-bold tabular-nums text-booking">
                    {v.commissionRate}%
                  </TableCell>
                  <TableCell>
                    <StatusBadge domain="venue" status={v.status} />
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
                          onClick={() => {
                            setReasonTarget({ venue: v, status: 'SUSPENDED' })
                            setReasonText('')
                          }}
                        >
                          Tạm ngưng
                        </Button>
                      ) : null}
                      {v.status === 'PENDING' ? (
                        <Button
                          variant="secondary"
                          disabled={statusMutation.isPending}
                          onClick={() => {
                            setReasonTarget({ venue: v, status: 'REJECTED' })
                            setReasonText('')
                          }}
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

      <Modal
        open={Boolean(reasonTarget)}
        onClose={() => {
          setReasonTarget(null)
          setReasonText('')
        }}
        title={
          reasonTarget?.status === 'REJECTED'
            ? `Từ chối cụm sân - ${reasonTarget?.venue.name ?? ''}`
            : `Tạm ngưng cụm sân - ${reasonTarget?.venue.name ?? ''}`
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!reasonTarget) return
            statusMutation.mutate({
              id: reasonTarget.venue.id,
              status: reasonTarget.status,
              reason: reasonText.trim() || undefined,
            })
          }}
          className="flex flex-col gap-4"
        >
          <Textarea
            label="Lý do (lưu vào nhật ký kiểm toán, tùy chọn)"
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
            maxLength={300}
            rows={3}
            placeholder="Ví dụ: Thiếu thông tin địa chỉ hoặc giấy phép hoạt động..."
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setReasonTarget(null)
                setReasonText('')
              }}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="danger"
              disabled={statusMutation.isPending}
            >
              {statusMutation.isPending ? 'Đang xử lý...' : 'Xác nhận'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
