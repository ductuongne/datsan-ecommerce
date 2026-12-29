'use client'

import { useRef, useState, type FormEvent } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Eye, RotateCcw, XCircle } from 'lucide-react'
import {
  Badge,
  Button,
  ConfirmDialog,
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
import { useDebounce } from '@/hooks/use-debounce'
import { ApiClientError, createIdempotencyKey, getApiErrorMessage } from '@/lib/api'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import {
  FULFILLMENT_LABELS,
  rejectReturnFormSchema,
  RETURN_STATUS_LABELS,
  RETURN_WINDOW_DAYS,
} from '../schemas/shop.schema'
import {
  approveReturnRequest,
  cancelReturnRequest,
  listReturnRequests,
  rejectReturnRequest,
} from '../services/return.service'
import type { ReturnRequestItem, ReturnStatus } from '@/types/shop'

export interface ReturnRequestsPanelProps {
  mode: 'user' | 'partner' | 'admin'
  initialSearch?: string
}

const SCOPE_BY_MODE = {
  user: 'my',
  partner: 'shop',
  admin: 'all',
} as const

export function ReturnRequestsPanel({
  mode,
  initialSearch = '',
}: ReturnRequestsPanelProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [search, setSearch] = useState(initialSearch)
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [statusFilter, setStatusFilter] = useState<ReturnStatus | ''>('')
  const [page, setPage] = useState(1)

  const [detailTarget, setDetailTarget] = useState<ReturnRequestItem | null>(null)
  const [approveTarget, setApproveTarget] = useState<ReturnRequestItem | null>(null)
  const [restock, setRestock] = useState(false)
  const [rejectTarget, setRejectTarget] = useState<ReturnRequestItem | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectError, setRejectError] = useState<string | null>(null)
  const [cancelTarget, setCancelTarget] = useState<ReturnRequestItem | null>(null)

  const approveIdempotencyRef = useRef<string | null>(null)
  const getApproveKey = () => {
    if (!approveIdempotencyRef.current) {
      approveIdempotencyRef.current = createIdempotencyKey()
    }
    return approveIdempotencyRef.current
  }

  const scope = SCOPE_BY_MODE[mode]
  const canModerate = mode === 'partner' || mode === 'admin'

  const returnsQuery = useQuery({
    queryKey: ['returns', mode, scope, debouncedSearch, statusFilter, page],
    queryFn: () =>
      listReturnRequests({
        scope,
        page,
        limit: 15,
        status: statusFilter || undefined,
        search: debouncedSearch || undefined,
      }),
  })

  const invalidateAfterReturnAction = (includeWalletAndAnalytics = false) => {
    void queryClient.invalidateQueries({ queryKey: ['returns'] })
    void queryClient.invalidateQueries({ queryKey: ['order'] })
    void queryClient.invalidateQueries({ queryKey: ['orders'] })
    void queryClient.invalidateQueries({ queryKey: ['partner', 'orders'] })
    void queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] })
    if (includeWalletAndAnalytics) {
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
      void queryClient.invalidateQueries({ queryKey: ['wallet'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'wallet'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'payouts'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'analytics'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'payments'] })
    }
  }

  const isStaleStateError = (err: unknown) =>
    err instanceof ApiClientError &&
    (err.statusCode === 400 || err.statusCode === 404 || err.statusCode === 409)

  const approveMutation = useMutation({
    mutationFn: ({ id, shouldRestock }: { id: number; shouldRestock: boolean }) =>
      approveReturnRequest(id, { restock: shouldRestock }, getApproveKey()),
    onSuccess: (updated) => {
      approveIdempotencyRef.current = null
      setApproveTarget(null)
      setRestock(false)
      invalidateAfterReturnAction(true)
      showToast(
        `Đã chấp nhận trả hàng #${updated.id} và hoàn ${formatVnd(updated.refundAmount)} vào ví khách`,
        'success',
      )
    },
    onError: (err) => {
      if (isStaleStateError(err)) {
        approveIdempotencyRef.current = null
        invalidateAfterReturnAction(false)
      }
      showToast(getApiErrorMessage(err, 'Không thể duyệt yêu cầu trả hàng'), 'error')
    },
  })

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      rejectReturnRequest(id, { rejectReason: reason }),
    onSuccess: (updated) => {
      setRejectTarget(null)
      setRejectReason('')
      setRejectError(null)
      invalidateAfterReturnAction(false)
      showToast(`Đã từ chối yêu cầu trả hàng #${updated.id}`, 'success')
    },
    onError: (err) => {
      if (isStaleStateError(err)) {
        invalidateAfterReturnAction(false)
      }
      setRejectError(getApiErrorMessage(err, 'Không thể từ chối yêu cầu trả hàng'))
    },
  })

  const cancelMutation = useMutation({
    mutationFn: (id: number) => cancelReturnRequest(id),
    onSuccess: (updated) => {
      setCancelTarget(null)
      invalidateAfterReturnAction(false)
      showToast(`Đã hủy yêu cầu trả hàng #${updated.id}`, 'success')
    },
    onError: (err) => {
      if (isStaleStateError(err)) {
        invalidateAfterReturnAction(false)
      }
      showToast(getApiErrorMessage(err, 'Không thể hủy yêu cầu trả hàng'), 'error')
    },
  })

  const openApproveModal = (item: ReturnRequestItem) => {
    approveIdempotencyRef.current = null
    setRestock(false)
    setApproveTarget(item)
  }

  const closeApproveModal = () => {
    if (approveMutation.isPending) return
    approveIdempotencyRef.current = null
    setApproveTarget(null)
    setRestock(false)
  }

  const openRejectModal = (item: ReturnRequestItem) => {
    setRejectReason('')
    setRejectError(null)
    setRejectTarget(item)
  }

  const closeRejectModal = () => {
    if (rejectMutation.isPending) return
    setRejectTarget(null)
    setRejectReason('')
    setRejectError(null)
  }

  const handleRejectSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!rejectTarget) return
    setRejectError(null)
    const parsed = rejectReturnFormSchema.safeParse({ rejectReason })
    if (!parsed.success) {
      setRejectError(parsed.error.issues[0]?.message ?? 'Lý do từ chối chưa hợp lệ')
      return
    }
    rejectMutation.mutate({ id: rejectTarget.id, reason: parsed.data.rejectReason })
  }

  const items = returnsQuery.data?.data ?? []
  const meta = returnsQuery.data?.meta

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-lg bg-surface p-4 sm:p-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_14rem_auto] lg:items-end">
          <input
            type="text"
            aria-label="Tìm yêu cầu trả hàng theo mã đơn, tên sản phẩm hoặc tên khách hàng"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder={
              mode === 'user'
                ? 'Tìm theo mã đơn hoặc tên sản phẩm...'
                : 'Tìm mã đơn, tên sản phẩm hoặc tên khách hàng...'
            }
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />
          <Select
            aria-label="Lọc trạng thái trả hàng"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as ReturnStatus | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả trạng thái' },
              ...Object.entries(RETURN_STATUS_LABELS).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
          />
          {search || statusFilter ? (
            <Button
              variant="secondary"
              onClick={() => {
                setSearch('')
                setStatusFilter('')
                setPage(1)
              }}
              leftIcon={<RotateCcw className="h-4 w-4" strokeWidth={1.75} />}
            >
              Đặt lại
            </Button>
          ) : null}
        </div>
      </section>

      {returnsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : returnsQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách trả hàng"
          description={getApiErrorMessage(returnsQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="shop" onClick={() => void returnsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="Chưa có yêu cầu trả hàng nào"
          description="Không có yêu cầu trả hàng khớp bộ lọc hiện tại."
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã YC / Đơn hàng</TableHeaderCell>
                {mode !== 'user' ? <TableHeaderCell>Khách hàng</TableHeaderCell> : null}
                {mode === 'admin' ? <TableHeaderCell>Cửa hàng</TableHeaderCell> : null}
                <TableHeaderCell>Sản phẩm & SL</TableHeaderCell>
                <TableHeaderCell>Tiền hoàn</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thời gian</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((item) => {
                const order = item.orderItem.order
                const refundLabel =
                  item.status === 'REFUNDED'
                    ? 'Đã hoàn vào ví'
                    : item.status === 'PENDING'
                      ? 'Tiền hoàn dự kiến'
                      : 'Không hoàn'
                return (
                  <TableRow key={item.id}>
                    <TableCell className="whitespace-nowrap">
                      <p className="font-mono font-bold tabular-nums text-primary">#{item.id}</p>
                      {mode === 'user' ? (
                        <Link
                          href={`/tai-khoan/orders/${order.orderCode}`}
                          className="font-mono text-micro font-bold tabular-nums text-shop hover:underline"
                        >
                          {order.orderCode}
                        </Link>
                      ) : (
                        <p className="font-mono text-micro tabular-nums text-secondary">
                          {order.orderCode}
                        </p>
                      )}
                    </TableCell>
                    {mode !== 'user' ? (
                      <TableCell>
                        <p className="font-bold text-primary">
                          {order.user?.fullName ?? `Khách #${order.userId}`}
                        </p>
                        {order.user?.phoneNumber ? (
                          <p className="font-mono text-micro tabular-nums text-secondary">
                            {order.user.phoneNumber}
                          </p>
                        ) : null}
                      </TableCell>
                    ) : null}
                    {mode === 'admin' ? (
                      <TableCell className="font-bold text-primary">
                        {order.shop?.name ?? `Shop #${order.shopId}`}
                      </TableCell>
                    ) : null}
                    <TableCell className="max-w-xs">
                      <p className="line-clamp-1 font-bold text-primary">
                        {item.orderItem.productName}
                      </p>
                      <p className="font-mono text-micro tabular-nums text-secondary">
                        Trả {item.quantity}/{item.orderItem.quantity} sp · {item.media.length} minh
                        chứng
                      </p>
                      <p className="line-clamp-1 text-micro text-secondary">{item.reason}</p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <p className="font-mono font-bold tabular-nums text-booking">
                        {formatVnd(item.refundAmount)}
                      </p>
                      <p className="text-micro text-secondary">{refundLabel}</p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge domain="return" status={item.status} />
                        {item.status === 'REFUNDED' && item.restock ? (
                          <Badge variant="neutral">Đã hoàn kho</Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono tabular-nums text-secondary">
                      {formatDateTimeVi(item.createdAt)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        <Button
                          variant="secondary"
                          onClick={() => setDetailTarget(item)}
                          leftIcon={<Eye className="h-4 w-4" strokeWidth={1.75} />}
                        >
                          Chi tiết
                        </Button>
                        {canModerate && item.status === 'PENDING' ? (
                          <>
                            <Button
                              variant="booking"
                              disabled={approveMutation.isPending}
                              onClick={() => openApproveModal(item)}
                              leftIcon={<CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />}
                            >
                              Chấp nhận
                            </Button>
                            <Button
                              variant="danger"
                              disabled={rejectMutation.isPending}
                              onClick={() => openRejectModal(item)}
                              leftIcon={<XCircle className="h-4 w-4" strokeWidth={1.75} />}
                            >
                              Từ chối
                            </Button>
                          </>
                        ) : null}
                        {mode === 'user' && item.status === 'PENDING' ? (
                          <Button
                            variant="danger"
                            disabled={cancelMutation.isPending}
                            onClick={() => setCancelTarget(item)}
                          >
                            Hủy yêu cầu
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          {meta ? (
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              onPageChange={setPage}
            />
          ) : null}
        </section>
      )}

      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={detailTarget ? `Chi tiết yêu cầu trả hàng #${detailTarget.id}` : 'Chi tiết trả hàng'}
        maxWidthClassName="max-w-2xl"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            {canModerate && detailTarget?.status === 'PENDING' ? (
              <>
                <Button
                  variant="danger"
                  onClick={() => {
                    const target = detailTarget
                    setDetailTarget(null)
                    openRejectModal(target)
                  }}
                >
                  Từ chối
                </Button>
                <Button
                  variant="booking"
                  onClick={() => {
                    const target = detailTarget
                    setDetailTarget(null)
                    openApproveModal(target)
                  }}
                >
                  Chấp nhận & Hoàn tiền
                </Button>
              </>
            ) : null}
            {mode === 'user' && detailTarget?.status === 'PENDING' ? (
              <Button
                variant="danger"
                onClick={() => {
                  const target = detailTarget
                  setDetailTarget(null)
                  setCancelTarget(target)
                }}
              >
                Hủy yêu cầu
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => setDetailTarget(null)}>
              Đóng
            </Button>
          </div>
        }
      >
        {detailTarget ? (
          <div className="flex flex-col gap-4 text-micro">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-subtle p-4">
              <div>
                <p className="font-mono text-body-bold font-bold tabular-nums text-primary">
                  {detailTarget.orderItem.order.orderCode}
                </p>
                <p className="text-secondary">
                  {FULFILLMENT_LABELS[detailTarget.orderItem.order.fulfillmentType]} | Tạo lúc{' '}
                  <span className="font-mono tabular-nums">
                    {formatDateTimeVi(detailTarget.createdAt)}
                  </span>
                </p>
              </div>
              <StatusBadge domain="return" status={detailTarget.status} />
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-lg bg-surface-subtle p-4 sm:grid-cols-2">
              <div>
                <p className="text-secondary">Sản phẩm trả</p>
                <p className="mt-0.5 font-bold text-primary">
                  {detailTarget.orderItem.productName}
                </p>
                <p className="font-mono tabular-nums text-secondary">
                  Số lượng: {detailTarget.quantity}/{detailTarget.orderItem.quantity} · Đơn giá{' '}
                  {formatVnd(detailTarget.orderItem.unitPrice)}
                </p>
              </div>
              <div>
                <p className="text-secondary">
                  {detailTarget.status === 'REFUNDED'
                    ? 'Đã hoàn vào ví khách'
                    : 'Tiền hoàn dự kiến (đã trừ voucher)'}
                </p>
                <p className="mt-0.5 font-mono text-h2 font-bold tabular-nums text-booking">
                  {formatVnd(detailTarget.refundAmount)}
                </p>
                {detailTarget.resolvedAt ? (
                  <p className="font-mono text-secondary tabular-nums">
                    Xử lý: {formatDateTimeVi(detailTarget.resolvedAt)}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="rounded-lg bg-surface-subtle p-4">
              <p className="font-bold text-primary">Lý do: {detailTarget.reason}</p>
              <p className="mt-1 whitespace-pre-line text-body text-secondary">
                {detailTarget.description}
              </p>
            </div>

            {detailTarget.status === 'REJECTED' && detailTarget.rejectReason ? (
              <div className="rounded-lg bg-error-soft p-4 text-error">
                <p className="font-bold">Lý do từ chối</p>
                <p className="mt-1">{detailTarget.rejectReason}</p>
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <p className="font-bold text-primary">
                Minh chứng đính kèm ({detailTarget.media.length})
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {detailTarget.media.map((m) =>
                  m.mediaType === 'VIDEO' ? (
                    <video
                      key={m.id}
                      src={m.mediaUrl}
                      controls
                      preload="metadata"
                      className="max-h-64 w-full rounded-lg bg-primary object-contain"
                    />
                  ) : (
                    <a
                      key={m.id}
                      href={m.mediaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="relative block h-48 w-full overflow-hidden rounded-lg bg-surface-muted"
                    >
                      <Image
                        src={m.mediaUrl}
                        alt={`Minh chứng trả hàng #${detailTarget.id}`}
                        fill
                        unoptimized={m.mediaUrl.startsWith('http')}
                        sizes="300px"
                        className="object-cover"
                      />
                    </a>
                  ),
                )}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(approveTarget)}
        onClose={closeApproveModal}
        title={`Chấp nhận trả hàng #${approveTarget?.id ?? ''}`}
        description="Hệ thống sẽ hoàn tiền gốc (đã trừ voucher) vào ví khách hàng ngay lập tức."
        maxWidthClassName="max-w-[30rem]"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={approveMutation.isPending}
              onClick={closeApproveModal}
            >
              Hủy
            </Button>
            <Button
              variant="booking"
              isLoading={approveMutation.isPending}
              loadingText="Đang hoàn tiền..."
              onClick={() => {
                if (!approveTarget) return
                approveMutation.mutate({ id: approveTarget.id, shouldRestock: restock })
              }}
            >
              Xác nhận & Hoàn tiền
            </Button>
          </>
        }
      >
        {approveTarget ? (
          <div className="flex flex-col gap-4 text-micro">
            <div className="rounded-lg bg-surface-subtle p-4">
              <p className="font-bold text-primary">
                {approveTarget.orderItem.productName} (SL trả: {approveTarget.quantity})
              </p>
              <p className="mt-1 text-secondary">
                Đơn hàng:{' '}
                <span className="font-mono font-bold text-primary">
                  {approveTarget.orderItem.order.orderCode}
                </span>
              </p>
              <p className="mt-1 text-secondary">
                Tiền hoàn dự kiến:{' '}
                <strong className="font-mono tabular-nums text-booking">
                  {formatVnd(approveTarget.refundAmount)}
                </strong>
              </p>
            </div>

            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg bg-surface-subtle p-3 text-primary">
              <input
                type="checkbox"
                checked={restock}
                disabled={approveMutation.isPending}
                onChange={(e) => {
                  approveIdempotencyRef.current = null
                  setRestock(e.target.checked)
                }}
                className="mt-0.5 h-5 w-5 shrink-0 accent-booking"
              />
              <div>
                <p className="font-bold">Cộng lại {approveTarget.quantity} sản phẩm vào tồn kho</p>
                <p className="mt-0.5 text-secondary">
                  {approveTarget.orderItem.order.fulfillmentType === 'DELIVERY'
                    ? 'Sẽ cộng vào tồn kho bán online (chỉ chọn nếu hàng còn nguyên vẹn để bán lại).'
                    : `Sẽ cộng vào tồn kho bán tại ${
                        approveTarget.orderItem.order.venue?.name ??
                        (approveTarget.orderItem.order.venueId !== null
                          ? `cụm sân #${approveTarget.orderItem.order.venueId}`
                          : 'sân nhận hàng')
                      } (chỉ chọn nếu hàng còn nguyên vẹn).`}
                </p>
              </div>
            </label>

            <div className="rounded-lg bg-shop-soft p-3 text-shop">
              Lưu ý: Thao tác này sẽ cộng tiền trực tiếp vào Ví DatSanVN của khách hàng, không hoàn
              voucher và không thể hoàn tác.
            </div>

            {mode === 'admin' ? (
              <div className="rounded-lg bg-error-soft p-3 font-bold text-error">
                Bạn đang xử lý tranh chấp với quyền Quản trị viên thay mặt cửa hàng.
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(rejectTarget)}
        onClose={closeRejectModal}
        title={`Từ chối yêu cầu trả hàng #${rejectTarget?.id ?? ''}`}
        maxWidthClassName="max-w-[30rem]"
      >
        <form onSubmit={handleRejectSubmit} className="flex flex-col gap-4" noValidate>
          {mode === 'admin' ? (
            <div className="rounded-lg bg-error-soft p-3 text-micro font-bold text-error">
              Bạn đang xử lý tranh chấp với quyền Quản trị viên thay mặt cửa hàng.
            </div>
          ) : null}
          <Textarea
            label="Lý do từ chối (bắt buộc)"
            rows={3}
            maxLength={500}
            value={rejectReason}
            onChange={(e) => {
              setRejectReason(e.target.value)
              if (rejectError) setRejectError(null)
            }}
            placeholder="Ví dụ: Sản phẩm đã qua sử dụng, thiếu tem mác hoặc không đúng minh chứng..."
            error={rejectError ?? undefined}
            microText="Từ 5 đến 500 ký tự. Lý do này sẽ gửi trực tiếp tới khách hàng."
            required
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={rejectMutation.isPending}
              onClick={closeRejectModal}
            >
              Đóng
            </Button>
            <Button
              type="submit"
              variant="danger"
              isLoading={rejectMutation.isPending}
              loadingText="Đang xử lý..."
            >
              Xác nhận từ chối
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => {
          if (!cancelMutation.isPending) setCancelTarget(null)
        }}
        onConfirm={() => {
          if (cancelTarget) cancelMutation.mutate(cancelTarget.id)
        }}
        title="Hủy yêu cầu trả hàng"
        message={`Bạn có chắc muốn hủy yêu cầu trả hàng #${cancelTarget?.id ?? ''}? Bạn vẫn có thể gửi lại yêu cầu mới nếu còn trong thời hạn ${RETURN_WINDOW_DAYS} ngày.`}
        confirmText="Xác nhận hủy"
        confirmVariant="danger"
        isSubmitting={cancelMutation.isPending}
      />
    </div>
  )
}
