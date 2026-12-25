'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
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
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import { PAYMENT_STATUS_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { listAdminTransactions } from '../services/payment.service'
import type { PaymentStatus } from '@/types/booking'
import type { PaymentProvider, PaymentTransactionItem, TransactionType } from '@/types/match'

const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  PAYMENT: 'Thanh toán',
  WALLET_TOPUP: 'Nạp ví',
  WALLET_REFUND: 'Hoàn tiền ví',
}

const PROVIDER_LABELS: Record<PaymentProvider, string> = {
  VIETQR: 'VietQR',
  INTERNAL_WALLET: 'Ví nội bộ',
}

export function AdminTransactionsView() {
  const [search, setSearch] = useState('')
  const [transactionType, setTransactionType] = useState<TransactionType | ''>('')
  const [status, setStatus] = useState<PaymentStatus | ''>('')
  const [provider, setProvider] = useState<PaymentProvider | ''>('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [selectedTx, setSelectedTx] = useState<PaymentTransactionItem | null>(null)

  const txQuery = useQuery({
    queryKey: ['admin', 'transactions', search, transactionType, status, provider, from, to, page],
    queryFn: () =>
      listAdminTransactions({
        page,
        limit: 20,
        search: search.trim() || undefined,
        transactionType: transactionType || undefined,
        status: status || undefined,
        provider: provider || undefined,
        from: from || undefined,
        to: to || undefined,
      }),
  })

  const transactions = txQuery.data?.data ?? []
  const meta = txQuery.data?.meta

  const visiblePaidTotal = transactions
    .filter((tx) => tx.status === 'PAID')
    .reduce((acc, tx) => acc + BigInt(tx.amount || '0'), BigInt(0))
  const visibleFailedCount = transactions.filter((tx) => tx.status === 'FAILED').length

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary md:text-h1">Sổ cái giao dịch thanh toán</h1>
          <p className="mt-1 text-micro text-secondary">
            Đối soát toàn bộ giao dịch VietQR, nạp ví, hoàn tiền và mã lỗi webhook trên sàn.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Mã GD, mã lỗi, email..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />

          <select
            aria-label="Lọc loại giao dịch"
            value={transactionType}
            onChange={(e) => {
              setTransactionType(e.target.value as TransactionType | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả loại GD</option>
            {Object.entries(TRANSACTION_TYPE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc trạng thái giao dịch"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as PaymentStatus | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả trạng thái</option>
            {Object.entries(PAYMENT_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc cổng thanh toán"
            value={provider}
            onChange={(e) => {
              setProvider(e.target.value as PaymentProvider | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả cổng</option>
            {Object.entries(PROVIDER_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Từ ngày"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value)
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 font-mono text-body tabular-nums text-primary"
          />

          <input
            type="date"
            aria-label="Đến ngày"
            value={to}
            onChange={(e) => {
              setTo(e.target.value)
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 font-mono text-body tabular-nums text-primary"
          />
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg bg-surface p-5">
          <p className="text-label font-bold text-secondary">Tổng giao dịch khớp lọc</p>
          <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
            {meta?.totalItems ?? transactions.length}
          </p>
        </div>
        <div className="rounded-lg bg-surface p-5">
          <p className="text-label font-bold text-secondary">Giá trị PAID (trang hiện tại)</p>
          <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-booking">
            {formatVnd(visiblePaidTotal.toString())}
          </p>
        </div>
        <div className="rounded-lg bg-surface p-5">
          <p className="text-label font-bold text-secondary">Giao dịch FAILED (trang hiện tại)</p>
          <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-error">
            {visibleFailedCount}
          </p>
        </div>
      </section>

      {txQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : txQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách giao dịch"
          description={getApiErrorMessage(txQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="booking" onClick={() => void txQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : transactions.length === 0 ? (
        <EmptyState
          title="Không có giao dịch nào"
          description="Không có giao dịch khớp bộ lọc hiện tại."
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Thời gian</TableHeaderCell>
                <TableHeaderCell>Mã giao dịch</TableHeaderCell>
                <TableHeaderCell>Người dùng</TableHeaderCell>
                <TableHeaderCell>Loại / Cổng</TableHeaderCell>
                <TableHeaderCell>Liên kết</TableHeaderCell>
                <TableHeaderCell>Số tiền</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {transactions.map((tx) => (
                <TableRow key={tx.id}>
                  <TableCell className="whitespace-nowrap font-mono text-micro tabular-nums text-secondary">
                    {formatDateTimeVi(tx.createdAt)}
                  </TableCell>
                  <TableCell className="font-mono font-bold text-primary">
                    {tx.providerTransId}
                  </TableCell>
                  <TableCell>
                    <p className="font-bold text-primary">
                      {tx.user?.fullName ?? `User #${tx.userId}`}
                    </p>
                    <p className="text-micro text-secondary">{tx.user?.email ?? ''}</p>
                  </TableCell>
                  <TableCell>
                    <p className="font-bold text-primary">
                      {TRANSACTION_TYPE_LABELS[tx.transactionType]}
                    </p>
                    <p className="text-micro text-secondary">{PROVIDER_LABELS[tx.provider]}</p>
                  </TableCell>
                  <TableCell className="font-mono text-micro tabular-nums text-secondary">
                    {tx.booking?.bookingCode ? <p>{tx.booking.bookingCode}</p> : null}
                    {tx.order?.orderCode ? <p>{tx.order.orderCode}</p> : null}
                    {!tx.booking?.bookingCode && !tx.order?.orderCode && tx.splitShareId ? (
                      <p>Share #{tx.splitShareId}</p>
                    ) : null}
                    {!tx.booking?.bookingCode && !tx.order?.orderCode && !tx.splitShareId ? (
                      <p>Ví nội bộ</p>
                    ) : null}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-booking">
                    {formatVnd(tx.amount)}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <Badge
                        variant={
                          tx.status === 'PAID'
                            ? 'success'
                            : tx.status === 'FAILED'
                              ? 'error'
                              : 'neutral'
                        }
                      >
                        {PAYMENT_STATUS_LABELS[tx.status]}
                      </Badge>
                      {tx.errorCode ? (
                        <span className="font-mono text-micro text-error">{tx.errorCode}</span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Button variant="secondary" onClick={() => setSelectedTx(tx)}>
                      Chi tiết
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

      <Modal
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        title={selectedTx ? `Chi tiết giao dịch #${selectedTx.id}` : 'Chi tiết giao dịch'}
        footer={
          <Button variant="secondary" onClick={() => setSelectedTx(null)}>
            Đóng
          </Button>
        }
      >
        {selectedTx ? (
          <div className="flex flex-col gap-3 text-micro">
            <div className="grid grid-cols-1 gap-3 rounded-lg bg-surface-subtle p-3 sm:grid-cols-2">
              <div>
                <p className="text-secondary">Mã giao dịch cổng</p>
                <p className="font-mono font-bold text-primary">{selectedTx.providerTransId}</p>
              </div>
              <div>
                <p className="text-secondary">Thời gian tạo</p>
                <p className="font-mono tabular-nums text-primary">
                  {formatDateTimeVi(selectedTx.createdAt)}
                </p>
              </div>
              <div>
                <p className="text-secondary">Loại giao dịch</p>
                <p className="font-bold text-primary">
                  {TRANSACTION_TYPE_LABELS[selectedTx.transactionType]}
                </p>
              </div>
              <div>
                <p className="text-secondary">Cổng thanh toán</p>
                <p className="font-bold text-primary">{PROVIDER_LABELS[selectedTx.provider]}</p>
              </div>
              <div>
                <p className="text-secondary">Số tiền</p>
                <p className="font-mono text-body-bold font-bold tabular-nums text-booking">
                  {formatVnd(selectedTx.amount)}
                </p>
              </div>
              <div>
                <p className="text-secondary">Trạng thái</p>
                <Badge
                  variant={
                    selectedTx.status === 'PAID'
                      ? 'success'
                      : selectedTx.status === 'FAILED'
                        ? 'error'
                        : 'neutral'
                  }
                >
                  {PAYMENT_STATUS_LABELS[selectedTx.status]}
                </Badge>
              </div>
            </div>

            {selectedTx.user ? (
              <div className="rounded-lg bg-surface-subtle p-3">
                <p className="font-bold text-primary">Người dùng</p>
                <p className="mt-1 text-primary">
                  {selectedTx.user.fullName} ({selectedTx.user.email})
                </p>
                {selectedTx.user.phoneNumber ? (
                  <p className="font-mono tabular-nums text-secondary">
                    {selectedTx.user.phoneNumber}
                  </p>
                ) : null}
              </div>
            ) : null}

            {selectedTx.errorCode ? (
              <div className="rounded-lg bg-error-soft p-3 text-error">
                <p className="font-bold">Mã lỗi đối soát</p>
                <p className="mt-1 font-mono">{selectedTx.errorCode}</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
