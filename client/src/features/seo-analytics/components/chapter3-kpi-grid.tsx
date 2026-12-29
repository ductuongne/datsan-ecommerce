'use client'

import {
  Clock,
  Receipt,
  Repeat,
  RotateCcw,
  ShoppingCart,
  Smile,
} from 'lucide-react'
import { SectionCard, StatCard, type StatCardTone } from '@/components/ui'
import { formatVnd } from '@/lib/format'
import type { AnalyticsOverviewData } from '@/types/analytics'

interface Chapter3KpiGridProps {
  kpis?: AnalyticsOverviewData['kpis']
  showCartAbandonment?: boolean
}

const ICON_TONE_CLASSES: Record<StatCardTone, string> = {
  primary: 'text-secondary',
  booking: 'text-booking',
  shop: 'text-shop',
  error: 'text-error',
}

function formatCycleHours(hours: number | null | undefined): string {
  if (hours === null || hours === undefined) return 'Chưa có'
  if (hours >= 48) {
    const days = Math.round((hours / 24) * 10) / 10
    return `${days} ngày`
  }
  return `${hours} giờ`
}

export function Chapter3KpiGrid({
  kpis,
  showCartAbandonment = true,
}: Chapter3KpiGridProps) {
  const aov = kpis?.averageOrderValue ?? '0'
  const totalTx = (kpis?.totalBookings ?? 0) + (kpis?.totalOrders ?? 0)

  const cartAbandonment = kpis?.cartAbandonmentRatePercent
  const addToCart = kpis?.addToCartSessions ?? 0
  const convertedCart = kpis?.convertedCartSessions ?? 0

  const returnRate = kpis?.returnRatePercent ?? 0
  const returnedOrders = kpis?.returnedOrders ?? 0
  const deliveredOrders = kpis?.deliveredOrders ?? 0

  const csat = kpis?.csatPercent ?? 0
  const positiveReviews = kpis?.positiveReviews ?? 0
  const totalReviews = kpis?.totalReviews ?? 0

  const repeatRate = kpis?.repeatPurchaseRatePercent ?? 0
  const repeatCustomers = kpis?.repeatCustomers ?? 0
  const uniqueCustomers = kpis?.uniqueCustomers ?? 0

  const cycleHours = kpis?.avgOrderCycleTimeHours
  const cycleSamples = kpis?.cycleTimeSampleCount ?? 0

  const cartTone: StatCardTone =
    cartAbandonment === undefined || addToCart === 0
      ? 'primary'
      : cartAbandonment >= 70
        ? 'error'
        : 'shop'

  const csatTone: StatCardTone =
    totalReviews === 0
      ? 'primary'
      : csat >= 80
        ? 'booking'
        : csat >= 60
          ? 'shop'
          : 'error'

  const returnTone: StatCardTone =
    deliveredOrders === 0
      ? 'primary'
      : returnRate >= 10
        ? 'error'
        : returnRate > 0
          ? 'shop'
          : 'booking'

  const repeatTone: StatCardTone =
    uniqueCustomers === 0 ? 'primary' : repeatCustomers > 0 ? 'booking' : 'shop'

  return (
    <SectionCard
      title="Chỉ số đánh giá hiệu quả TMĐT (6 nhóm KPI)"
      description={
        showCartAbandonment
          ? 'Đo lường đồng thời Kinh doanh (AOV), Giao dịch (Bỏ giỏ), Marketing (Mua lặp lại), Vận hành (Chu trình giao) và Khách hàng (CSAT, Trả hàng).'
          : 'Đo lường trực tiếp chất lượng vận hành, mức độ hài lòng và tỷ lệ giữ chân khách hàng của cụm sân và gian hàng.'
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          surface="subtle"
          label="Giá trị đơn TB (AOV)"
          value={formatVnd(aov)}
          tone="booking"
          icon={<Receipt className="h-5 w-5 text-booking" strokeWidth={1.75} />}
          subtext={`Trên ${totalTx} giao dịch đã thanh toán`}
        />

        {showCartAbandonment ? (
          <StatCard
            surface="subtle"
            label="Tỷ lệ bỏ giỏ hàng"
            value={
              cartAbandonment === undefined
                ? 'N/A'
                : addToCart > 0
                  ? `${cartAbandonment}%`
                  : 'Chưa có'
            }
            tone={cartTone}
            icon={
              <ShoppingCart
                className={`h-5 w-5 ${ICON_TONE_CLASSES[cartTone]}`}
                strokeWidth={1.75}
              />
            }
            subtext={
              cartAbandonment !== undefined
                ? `${convertedCart}/${addToCart} phiên thêm giỏ chốt đơn`
                : 'Bỏ lọc sân hoặc bộ môn để xem theo phiên toàn sàn'
            }
          />
        ) : null}

        <StatCard
          surface="subtle"
          label="Tỷ lệ mua lặp lại"
          value={uniqueCustomers > 0 ? `${repeatRate}%` : 'Chưa có'}
          tone={repeatTone}
          icon={
            <Repeat
              className={`h-5 w-5 ${ICON_TONE_CLASSES[repeatTone]}`}
              strokeWidth={1.75}
            />
          }
          subtext={`${repeatCustomers}/${uniqueCustomers} khách có từ 2 giao dịch`}
        />

        <StatCard
          surface="subtle"
          label="Hài lòng khách hàng (CSAT)"
          value={totalReviews > 0 ? `${csat}%` : 'Chưa có'}
          tone={csatTone}
          icon={
            <Smile
              className={`h-5 w-5 ${ICON_TONE_CLASSES[csatTone]}`}
              strokeWidth={1.75}
            />
          }
          subtext={`${positiveReviews}/${totalReviews} đánh giá đạt 4 đến 5 sao`}
        />

        <StatCard
          surface="subtle"
          label="Tỷ lệ trả hàng (Return Rate)"
          value={deliveredOrders > 0 ? `${returnRate}%` : 'Chưa có'}
          tone={returnTone}
          icon={
            <RotateCcw
              className={`h-5 w-5 ${ICON_TONE_CLASSES[returnTone]}`}
              strokeWidth={1.75}
            />
          }
          subtext={`${returnedOrders}/${deliveredOrders} đơn đã giao phát sinh hoàn trả`}
        />

        <StatCard
          surface="subtle"
          label="Thời gian giao TB (Cycle Time)"
          value={formatCycleHours(cycleHours)}
          tone="primary"
          icon={<Clock className="h-5 w-5 text-secondary" strokeWidth={1.75} />}
          subtext={
            cycleSamples > 0
              ? `Trung bình từ lúc đặt đến khi giao (${cycleSamples} đơn)`
              : 'Chưa có đơn ghi nhận mốc thời gian giao hàng'
          }
        />
      </div>
    </SectionCard>
  )
}
