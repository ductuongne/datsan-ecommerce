'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { RotateCcw } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Pagination,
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
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import { useDebounce } from '@/hooks/use-debounce'
import { listAdminTransactions } from '../services/payment.service'
import type { PaymentStatus } from '@/types/booking'
import type { PaymentProvider, TransactionType } from '@/types/match'

export function AdminPaymentsView() {
  const searchParams = useSearchParams()
  return <AdminPaymentsViewInner key={searchParams.toString()} />
}

function AdminPaymentsViewInner() {
  const searchParams = useSearchParams()
  const [status, setStatus] = useState<PaymentStatus | ''>(
    () => (searchParams.get('status') as PaymentStatus | null) || '',
  )
  const [transactionType, setTransactionType] = useState<TransactionType | ''>(
    () => (searchParams.get('transactionType') as TransactionType | null) || '',
  )
  const [provider, setProvider] = useState<PaymentProvider | ''>('')
  const [errorCode, setErrorCode] = useState(() => searchParams.get('errorCode') || '')
  const [excludePayouts, setExcludePayouts] = useState(
    () => searchParams.get('excludePayouts') === 'true',
  )
  const [search, setSearch] = useState(() => searchParams.get('search') || '')
  const debouncedErrorCode = useDebounce(errorCode.trim(), 300)
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [from, setFrom] = useState(() => searchParams.get('from') || '')
  const [to, setTo] = useState(() => searchParams.get('to') || '')
  const [page, setPage] = useState(1)

  const txQuery = useQuery({
    queryKey: [
      'admin',
      'payments',
      status,
      transactionType,
      provider,
      debouncedErrorCode,
      excludePayouts,
      debouncedSearch,
      from,
      to,
      page,
    ],
    queryFn: () =>
      listAdminTransactions({
        page,
        limit: 20,
        status: status || undefined,
        transactionType: transactionType || undefined,
        provider: provider || undefined,
        errorCode: debouncedErrorCode || undefined,
        excludePayouts: excludePayouts ? true : undefined,
        search: debouncedSearch || undefined,
        from: from || undefined,
        to: to || undefined,
      }),
  })

  const items = txQuery.data?.data ?? []
  const meta = txQuery.data?.meta

  const handleReset = () => {
    setStatus('')
    setTransactionType('')
    setProvider('')
    setErrorCode('')
    setExcludePayouts(false)
    setSearch('')
    setFrom('')
    setTo('')
    setPage(1)
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-h2 font-bold text-primary">
              Giao dịch thanh toán & Đối soát
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Tra cứu giao dịch VietQR, ví nội bộ, hoàn tiền và các mã lỗi đối soát từ Dashboard.
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={handleReset}
            leftIcon={<RotateCcw className="h-4 w-4" />}
          >
            Đặt lại bộ lọc
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Tìm mã GD / email / đơn"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="SEPAY-..., BK-..., ORD-..."
          />
          <Select
            label="Trạng thái"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as PaymentStatus | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả' },
              { value: 'PAID', label: 'Thành công (PAID)' },
              { value: 'FAILED', label: 'Thất bại (FAILED)' },
              { value: 'PENDING', label: 'Đang chờ (PENDING)' },
              { value: 'REFUNDED', label: 'Hoàn tiền (REFUNDED)' },
            ]}
          />
          <Select
            label="Loại giao dịch"
            value={transactionType}
            onChange={(e) => {
              setTransactionType(e.target.value as TransactionType | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả' },
              { value: 'PAYMENT', label: 'PAYMENT' },
              { value: 'WALLET_TOPUP', label: 'WALLET_TOPUP' },
              { value: 'WALLET_REFUND', label: 'WALLET_REFUND' },
            ]}
          />
          <Select
            label="Cổng thanh toán"
            value={provider}
            onChange={(e) => {
              setProvider(e.target.value as PaymentProvider | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả' },
              { value: 'VIETQR', label: 'VIETQR' },
              { value: 'INTERNAL_WALLET', label: 'INTERNAL_WALLET' },
            ]}
          />
          <Input
            label="Mã lỗi (errorCode)"
            value={errorCode}
            onChange={(e) => {
              setErrorCode(e.target.value)
              setPage(1)
            }}
            placeholder="UNDERPAID_AMOUNT..."
          />
          <Input
            label="Từ ngày"
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value)
              setPage(1)
            }}
          />
          <Input
            label="Đến ngày"
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value)
              setPage(1)
            }}
          />
          <div className="flex items-end">
            <label className="flex h-11 w-full cursor-pointer items-center gap-2 rounded-md border border-outline bg-surface px-3 text-micro font-bold text-primary">
              <input
                type="checkbox"
                checked={excludePayouts}
                onChange={(e) => {
                  setExcludePayouts(e.target.checked)
                  setPage(1)
                }}
                className="h-4 w-4"
              />
              <span>Ẩn giải ngân đối tác (PAYOUT)</span>
            </label>
          </div>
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
      ) : items.length === 0 ? (
        <EmptyState
          title="Chưa có giao dịch nào"
          description="Không có bản ghi thanh toán khớp bộ lọc hiện tại."
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã tham chiếu</TableHeaderCell>
                <TableHeaderCell>Khách hàng</TableHeaderCell>
                <TableHeaderCell>Loại / Cổng</TableHeaderCell>
                <TableHeaderCell>Liên kết</TableHeaderCell>
                <TableHeaderCell>Số tiền</TableHeaderCell>
                <TableHeaderCell>Trạng thái / Lỗi</TableHeaderCell>
                <TableHeaderCell>Thời gian</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((tx) => (
                <TableRow key={tx.id}>
                  <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums">
                    {tx.providerTransId}
                  </TableCell>
                  <TableCell>
                    <p className="font-bold text-primary">
                      {tx.user?.fullName ?? `#${tx.userId}`}
                    </p>
                    <p className="text-micro text-secondary">{tx.user?.email}</p>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <p className="font-mono text-micro">{tx.transactionType}</p>
                      {tx.providerTransId.startsWith('PAYOUT-') ? (
                        <Badge variant="shop">Giải ngân đối tác</Badge>
                      ) : null}
                      <p className="text-micro text-secondary">{tx.provider}</p>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-micro">
                    {tx.booking?.bookingCode ?? tx.order?.orderCode ?? '-'}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-primary">
                    {formatVnd(tx.amount)}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <Badge
                        variant={
                          tx.status === 'FAILED'
                            ? 'error'
                            : tx.transactionType === 'WALLET_REFUND' ||
                                tx.status === 'REFUNDED'
                              ? 'shop'
                              : tx.status === 'PAID'
                                ? 'success'
                                : 'neutral'
                        }
                      >
                        {tx.transactionType === 'WALLET_REFUND'
                          ? 'REFUNDED'
                          : tx.status}
                      </Badge>
                      {tx.errorCode ? (
                        <span className="font-mono text-micro text-error">
                          {tx.errorCode}
                        </span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums text-secondary">
                    {formatDateTimeVi(tx.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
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
    </div>
  )
}
