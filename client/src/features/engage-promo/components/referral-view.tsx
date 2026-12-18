'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, Gift } from 'lucide-react'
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
import { formatDateVi, formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import { getMyReferralOverview } from '../services/referral.service'

export function ReferralView() {
  const { showToast } = useToast()
  const [page, setPage] = useState(1)

  const referralQuery = useQuery({
    queryKey: ['referrals', 'me', page],
    queryFn: () => getMyReferralOverview(page, 10),
  })

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      showToast(`Đã sao chép ${label}`, 'success')
    } catch {
      showToast('Không thể sao chép tự động', 'neutral')
    }
  }

  if (referralQuery.isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-44 w-full" rounded="lg" />
        <Skeleton className="h-64 w-full" rounded="lg" />
      </div>
    )
  }

  if (referralQuery.isError || !referralQuery.data) {
    return (
      <EmptyState
        title="Không thể tải thông tin giới thiệu"
        description={
          referralQuery.error instanceof ApiClientError
            ? referralQuery.error.message
            : 'Vui lòng thử lại sau.'
        }
        action={
          <Button variant="booking" onClick={() => void referralQuery.refetch()}>
            Thử lại
          </Button>
        }
      />
    )
  }

  const { link, stats, records, pagination } = referralQuery.data

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-md bg-booking-soft text-booking">
            <Gift className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <div>
            <h1 className="text-h2 font-bold text-primary">Giới thiệu bạn bè</h1>
            <p className="text-micro text-secondary">
              Nhận ngay voucher 50.000 đ khi bạn bè đăng ký qua link và hoàn tất thanh toán đầu
              tiên.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-md bg-surface-subtle p-4">
            <div>
              <p className="text-micro text-secondary">Mã giới thiệu của bạn</p>
              <p className="font-mono text-h2 font-bold tabular-nums text-booking">
                {link.code}
              </p>
            </div>
            <Button
              variant="secondary"
              onClick={() => handleCopy(link.code, 'mã giới thiệu')}
              leftIcon={<Copy className="h-4 w-4" strokeWidth={1.75} />}
            >
              Sao chép
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md bg-surface-subtle p-4">
            <div className="min-w-0 flex-1">
              <p className="text-micro text-secondary">Liên kết mời bạn bè</p>
              <p className="truncate font-mono text-label font-bold text-primary">
                {link.shareUrl}
              </p>
            </div>
            <Button
              variant="booking"
              onClick={() => handleCopy(link.shareUrl, 'link giới thiệu')}
              leftIcon={<Copy className="h-4 w-4" strokeWidth={1.75} />}
            >
              Chép link
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-md bg-surface-subtle p-4">
            <p className="text-micro text-secondary">Lượt nhấp link</p>
            <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
              {stats.totalClicks}
            </p>
          </div>
          <div className="rounded-md bg-surface-subtle p-4">
            <p className="text-micro text-secondary">Đã đăng ký</p>
            <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
              {stats.totalRegistered}
            </p>
          </div>
          <div className="rounded-md bg-surface-subtle p-4">
            <p className="text-micro text-secondary">Đã nhận thưởng</p>
            <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-booking">
              {stats.totalRewarded}
            </p>
          </div>
          <div className="rounded-md bg-surface-subtle p-4">
            <p className="text-micro text-secondary">Tỷ lệ chuyển đổi</p>
            <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
              {stats.conversionRate}%
            </p>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <h2 className="text-h2 font-bold text-primary">Danh sách bạn bè đã mời</h2>

        {records.length === 0 ? (
          <EmptyState
            title="Chưa có bạn bè nào đăng ký"
            description="Hãy sao chép link giới thiệu ở trên và gửi cho bạn bè cùng chơi thể thao."
            action={
              <Button
                variant="booking"
                onClick={() => handleCopy(link.shareUrl, 'link giới thiệu')}
              >
                Sao chép link mời
              </Button>
            }
          />
        ) : (
          <>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Bạn bè</TableHeaderCell>
                  <TableHeaderCell>Trạng thái</TableHeaderCell>
                  <TableHeaderCell>Voucher thưởng</TableHeaderCell>
                  <TableHeaderCell>Ngày tham gia</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {records.map((record) => (
                  <TableRow key={record.id}>
                    <TableCell>
                      <p className="font-bold text-primary">{record.referredUser.fullName}</p>
                      <p className="text-micro text-secondary">{record.referredUser.email}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant={record.status === 'REWARDED' ? 'success' : 'neutral'}>
                        {record.status === 'REWARDED'
                          ? 'Đã thưởng'
                          : record.status === 'FIRST_ORDER_PAID'
                            ? 'Đã thanh toán'
                            : 'Đã đăng ký'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {record.rewardVoucher ? (
                        <span className="font-mono font-bold tabular-nums text-booking">
                          {record.rewardVoucher.code} ({formatVnd(record.rewardVoucher.discountValue)})
                        </span>
                      ) : (
                        <span className="text-secondary">Chờ giao dịch đầu tiên</span>
                      )}
                    </TableCell>
                    <TableCell className="font-mono tabular-nums text-secondary">
                      {formatDateVi(record.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {pagination ? (
              <Pagination
                page={pagination.page}
                totalPages={pagination.totalPages}
                onPageChange={setPage}
              />
            ) : null}
          </>
        )}
      </section>
    </div>
  )
}
