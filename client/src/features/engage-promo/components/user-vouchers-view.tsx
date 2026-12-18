'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, Ticket } from 'lucide-react'
import { Badge, Button, EmptyState, Pagination, Skeleton, Tabs } from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { formatDateVi, formatTimeShort, formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import { listMyVouchers, listPublicVouchers } from '../services/voucher.service'
import type { VoucherItem } from '@/types/promo'

export function UserVouchersView() {
  const { showToast } = useToast()
  const [tab, setTab] = useState<'MY' | 'PUBLIC'>('MY')
  const [page, setPage] = useState(1)

  const myVouchersQuery = useQuery({
    queryKey: ['vouchers', 'my'],
    queryFn: listMyVouchers,
    enabled: tab === 'MY',
  })

  const publicVouchersQuery = useQuery({
    queryKey: ['vouchers', 'public', page],
    queryFn: () => listPublicVouchers({ page, limit: 12, isActive: true }),
    enabled: tab === 'PUBLIC',
  })

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      showToast(`Đã sao chép mã ${code}`, 'success')
    } catch {
      showToast('Không thể sao chép mã', 'neutral')
    }
  }

  const isLoading = tab === 'MY' ? myVouchersQuery.isLoading : publicVouchersQuery.isLoading
  const isError = tab === 'MY' ? myVouchersQuery.isError : publicVouchersQuery.isError
  const error = tab === 'MY' ? myVouchersQuery.error : publicVouchersQuery.error
  const items: VoucherItem[] =
    tab === 'MY' ? myVouchersQuery.data ?? [] : publicVouchersQuery.data?.data ?? []
  const meta = tab === 'PUBLIC' ? publicVouchersQuery.data?.meta : undefined

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Ví Voucher & Khuyến mãi</h1>
          <p className="mt-1 text-micro text-secondary">
            Quản lý mã giảm giá cá nhân và các ưu đãi đang mở trên toàn sàn.
          </p>
        </div>
        <Tabs
          items={[
            { value: 'MY', label: 'Voucher của tôi' },
            { value: 'PUBLIC', label: 'Ưu đãi đang mở' },
          ]}
          value={tab}
          onChange={(val) => {
            setTab(val as 'MY' | 'PUBLIC')
            setPage(1)
          }}
        />
      </section>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-40 w-full" rounded="lg" />
          ))}
        </div>
      ) : isError ? (
        <EmptyState
          title="Không thể tải danh sách voucher"
          description={
            error instanceof ApiClientError ? error.message : 'Vui lòng thử lại sau.'
          }
          action={
            <Button
              variant="booking"
              onClick={() =>
                void (tab === 'MY' ? myVouchersQuery.refetch() : publicVouchersQuery.refetch())
              }
            >
              Thử lại
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Ticket className="h-6 w-6" strokeWidth={1.75} />}
          title="Chưa có voucher khả dụng"
          description={
            tab === 'MY'
              ? 'Mời bạn bè đăng ký qua link giới thiệu để nhận voucher thưởng 50.000 đ.'
              : 'Hiện chưa có chương trình khuyến mãi công khai nào.'
          }
          action={
            tab === 'MY' ? (
              <Button variant="booking" onClick={() => setTab('PUBLIC')}>
                Xem ưu đãi công khai
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {items.map((voucher) => {
              const discountLabel =
                voucher.discountType === 'PERCENTAGE'
                  ? `Giảm ${voucher.discountValue}%`
                  : `Giảm ${formatVnd(voucher.discountValue)}`
              return (
                <div
                  key={voucher.id}
                  className="flex flex-col justify-between gap-4 rounded-lg bg-surface p-5"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={voucher.appliesTo === 'ORDER' ? 'shop' : 'success'}>
                        {voucher.appliesTo === 'BOOKING'
                          ? 'Đặt sân'
                          : voucher.appliesTo === 'ORDER'
                            ? 'Cửa hàng'
                            : 'Đặt sân & Cửa hàng'}
                      </Badge>
                      <span className="font-mono text-micro tabular-nums text-secondary">
                        HSD: {formatDateVi(voucher.endDate)}
                      </span>
                    </div>

                    <p className="font-mono text-h2 font-bold tabular-nums text-booking">
                      {discountLabel}
                    </p>
                    <p className="text-micro text-secondary">
                      Đơn tối thiểu {formatVnd(voucher.minOrderValue)}
                      {voucher.discountType === 'PERCENTAGE' && voucher.maxDiscountAmt
                        ? ` - Giảm tối đa ${formatVnd(voucher.maxDiscountAmt)}`
                        : ''}
                      {voucher.applicableStartTime && voucher.applicableEndTime
                        ? ` - Khung giờ ${formatTimeShort(voucher.applicableStartTime)} - ${formatTimeShort(voucher.applicableEndTime)}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-md bg-surface-subtle p-3">
                    <span className="font-mono text-body-bold font-bold tabular-nums text-primary">
                      {voucher.code}
                    </span>
                    <Button
                      variant="secondary"
                      onClick={() => handleCopyCode(voucher.code)}
                      leftIcon={<Copy className="h-4 w-4" strokeWidth={1.75} />}
                    >
                      Sao chép
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>

          {meta ? (
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              onPageChange={setPage}
            />
          ) : null}
        </>
      )}
    </div>
  )
}
