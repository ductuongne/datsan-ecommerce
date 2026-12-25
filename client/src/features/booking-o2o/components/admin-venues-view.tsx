'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatTimeShort } from '@/lib/format'
import { VIETNAM_PROVINCES } from '@/lib/geo'
import { SPORT_LABELS } from '../schemas/booking.schema'
import { useToast } from '@/providers/toast-provider'
import { getVenueBySlug, listVenues, updateVenueStatus } from '../services/venue.service'
import type { VenueDetailItem, VenueStatus, VenueSummaryItem } from '@/types/booking'

export function AdminVenuesView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [search, setSearch] = useState('')
  const [province, setProvince] = useState('')
  const [statusFilter, setStatusFilter] = useState<VenueStatus | ''>('')
  const [page, setPage] = useState(1)
  const [detailVenue, setDetailVenue] = useState<VenueDetailItem | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [reasonTarget, setReasonTarget] = useState<{
    venue: VenueSummaryItem
    status: 'SUSPENDED' | 'REJECTED'
  } | null>(null)
  const [reasonText, setReasonText] = useState('')

  const venuesQuery = useQuery({
    queryKey: ['admin', 'venues', search, province, statusFilter, page],
    queryFn: () =>
      listVenues({
        includeAll: true,
        search: search.trim() || undefined,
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

  const openDetail = async (venue: VenueSummaryItem) => {
    setDetailVenue(venue)
    setDetailLoading(true)
    try {
      const full = await getVenueBySlug(venue.slug)
      setDetailVenue(full)
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Không thể tải chi tiết cụm sân'), 'error')
    } finally {
      setDetailLoading(false)
    }
  }

  const venues = venuesQuery.data?.data ?? []
  const meta = venuesQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary md:text-h1">Kiểm duyệt cụm sân</h1>
          <p className="mt-1 text-micro text-secondary">
            Duyệt, tạm ngưng hoặc từ chối cụm sân đăng ký mới trên hệ thống.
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
            placeholder="Tìm tên cụm sân, địa chỉ..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />

          <select
            aria-label="Lọc tỉnh thành"
            value={province}
            onChange={(e) => {
              setProvince(e.target.value)
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả tỉnh/thành</option>
            {VIETNAM_PROVINCES.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>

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
        </div>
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
                <TableHeaderCell>Khu vực & Giờ mở</TableHeaderCell>
                <TableHeaderCell>Chủ sân & SĐT</TableHeaderCell>
                <TableHeaderCell>Sân / Đánh giá</TableHeaderCell>
                <TableHeaderCell>Hoa hồng</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {venues.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>
                    <p className="font-bold text-primary">{v.name}</p>
                    <p className="text-micro text-secondary">{v.fullAddress}</p>
                  </TableCell>
                  <TableCell>
                    <p className="text-primary">
                      {v.district}, {v.province}
                    </p>
                    <p className="font-mono text-micro tabular-nums text-secondary">
                      {formatTimeShort(v.openTime)} - {formatTimeShort(v.closeTime)}
                    </p>
                  </TableCell>
                  <TableCell>
                    <p className="text-primary">{v.owner.fullName}</p>
                    <p className="font-mono text-micro tabular-nums text-secondary">
                      {v.phoneNumber}
                    </p>
                  </TableCell>
                  <TableCell className="font-mono text-micro tabular-nums">
                    <p className="font-bold text-primary">{v._count?.courts ?? 0} sân con</p>
                    <p className="text-secondary">
                      {v.averageRating}/5 ({v.reviewCount})
                    </p>
                  </TableCell>
                  <TableCell className="font-mono font-bold tabular-nums text-booking">
                    {v.commissionRate}%
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        v.status === 'ACTIVE'
                          ? 'success'
                          : v.status === 'SUSPENDED' || v.status === 'REJECTED'
                            ? 'error'
                            : 'neutral'
                      }
                    >
                      {v.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" onClick={() => void openDetail(v)}>
                        Chi tiết
                      </Button>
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
        open={Boolean(detailVenue)}
        onClose={() => setDetailVenue(null)}
        title={detailVenue ? `Chi tiết cụm sân - ${detailVenue.name}` : 'Chi tiết cụm sân'}
        maxWidthClassName="max-w-2xl"
        footer={
          <Button variant="secondary" onClick={() => setDetailVenue(null)}>
            Đóng
          </Button>
        }
      >
        {detailVenue ? (
          <div className="flex flex-col gap-4 text-micro">
            {detailLoading ? <Skeleton className="h-20 w-full" rounded="md" /> : null}
            <div className="grid grid-cols-1 gap-3 rounded-lg bg-surface-subtle p-3 sm:grid-cols-2">
              <div>
                <p className="text-secondary">Địa chỉ</p>
                <p className="font-bold text-primary">{detailVenue.fullAddress}</p>
              </div>
              <div>
                <p className="text-secondary">Liên hệ & Giờ mở cửa</p>
                <p className="font-mono tabular-nums text-primary">
                  {detailVenue.phoneNumber} | {formatTimeShort(detailVenue.openTime)} -{' '}
                  {formatTimeShort(detailVenue.closeTime)}
                </p>
              </div>
            </div>
            <div className="rounded-lg bg-surface-subtle p-3">
              <p className="font-bold text-primary">Mô tả</p>
              <p className="mt-1 whitespace-pre-line text-secondary">{detailVenue.description}</p>
            </div>
            {detailVenue.amenities.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {detailVenue.amenities.map((item) => (
                  <Badge key={item} variant="neutral">
                    {item}
                  </Badge>
                ))}
              </div>
            ) : null}
            {detailVenue.courts && detailVenue.courts.length > 0 ? (
              <div className="flex flex-col gap-2">
                <p className="font-bold text-primary">
                  Danh sách sân con ({detailVenue.courts.length})
                </p>
                {detailVenue.courts.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-subtle p-2.5"
                  >
                    <span className="font-bold text-primary">
                      {c.name} ({SPORT_LABELS[c.sportType]})
                    </span>
                    <span className="text-secondary">
                      {c.surfaceType} | {c.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(reasonTarget)}
        onClose={() => {
          setReasonTarget(null)
          setReasonText('')
        }}
        title={
          reasonTarget?.status === 'REJECTED'
            ? `Từ chối cụm sân - ${reasonTarget.venue.name}`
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
            label="Lý do (lưu nhật ký kiểm duyệt)"
            rows={3}
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
            placeholder="Nhập lý do từ chối hoặc tạm ngưng..."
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
            <Button type="submit" variant="danger" disabled={statusMutation.isPending}>
              {statusMutation.isPending ? 'Đang xử lý...' : 'Xác nhận'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
