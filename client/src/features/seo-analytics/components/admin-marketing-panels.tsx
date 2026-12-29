'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, FileText, Gift } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  SectionCard,
  Skeleton,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  getButtonClassName,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { SPORT_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { getAdminReferralOverview } from '@/features/engage-promo/services/referral.service'
import { getSeoPerformance } from '../services/analytics.service'

const SeoPerformanceEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.SeoPerformanceEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)

interface AdminMarketingPanelsProps {
  from: string
  to: string
  cacheKey: string
}

export function AdminMarketingPanels({
  from,
  to,
  cacheKey,
}: AdminMarketingPanelsProps) {
  const seoQuery = useQuery({
    queryKey: ['admin', 'analytics', 'seo-performance', cacheKey],
    queryFn: () => getSeoPerformance({ from, to }),
  })

  const referralQuery = useQuery({
    queryKey: ['admin', 'referrals', 'overview'],
    queryFn: getAdminReferralOverview,
    staleTime: 60_000,
  })

  const seo = seoQuery.data
  const referral = referralQuery.data

  return (
    <div className="flex flex-col gap-6">
      <SectionCard
        title="Hiệu quả bài viết SEO ra đơn đặt sân"
        description="Đối chiếu phiên đọc bài cẩm nang theo khu vực và số lượt đặt sân chuyển đổi thực tế (chỉ lọc theo khoảng ngày)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">Chỉ lọc theo khoảng ngày</Badge>
            <Link
              href="/admin/blog"
              className={getButtonClassName({ variant: 'secondary' })}
            >
              <FileText className="h-4 w-4" strokeWidth={1.75} />
              <span>Quản lý bài viết</span>
            </Link>
          </div>
        }
      >
        {seoQuery.isLoading ? (
          <Skeleton className="h-64 w-full" rounded="lg" />
        ) : seoQuery.isError ? (
          <EmptyState
            title="Không thể tải hiệu quả SEO"
            description={getApiErrorMessage(seoQuery.error, 'Vui lòng thử lại sau.')}
            action={
              <Button variant="booking" onClick={() => void seoQuery.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : !seo || seo.articles.length === 0 ? (
          <p className="text-micro text-secondary">
            Chưa có bài viết SEO đã xuất bản trong kỳ báo cáo.
          </p>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <StatCard
                surface="subtle"
                label="Bài viết xuất bản"
                value={seo.totalArticles}
                subtext="Bài viết chuẩn SEO theo quận"
              />
              <StatCard
                surface="subtle"
                label="Tổng lượt xem bài viết"
                value={seo.totalViews.toLocaleString('vi-VN')}
                tone="booking"
                subtext="Lượt đọc tích lũy trên Cẩm nang"
              />
              <StatCard
                surface="subtle"
                label="Doanh thu quy đổi từ SEO"
                value={formatVnd(
                  seo.attributedSummary?.revenue ??
                    seo.articles
                      .reduce(
                        (sum, a) => sum + BigInt(a.attributedRevenue || '0'),
                        BigInt(0),
                      )
                      .toString(),
                )}
                tone="shop"
                subtext={`${
                  seo.attributedSummary?.bookings ??
                  seo.articles.reduce((sum, a) => sum + a.attributedBookings, 0)
                } booking trực tiếp từ phiên đọc`}
              />
            </div>

            <SeoPerformanceEChart articles={seo.articles} />

            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Bài viết</TableHeaderCell>
                  <TableHeaderCell>Khu vực & Môn</TableHeaderCell>
                  <TableHeaderCell>Lượt xem / Phiên</TableHeaderCell>
                  <TableHeaderCell>Ra đơn trực tiếp</TableHeaderCell>
                  <TableHeaderCell>Doanh thu khu vực</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {seo.articles.slice(0, 8).map((art) => (
                  <TableRow key={art.id}>
                    <TableCell className="max-w-xs">
                      <Link
                        href={`/blog/${art.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-1 font-bold text-primary hover:text-booking hover:underline"
                      >
                        <span className="line-clamp-1">{art.title}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant="neutral">{art.targetDistrict}</Badge>
                        {art.sportType ? (
                          <Badge variant="success">{SPORT_LABELS[art.sportType]}</Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono tabular-nums">
                      {art.viewCount.toLocaleString('vi-VN')} / {art.trackedSessions}
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-booking">
                      {art.attributedBookings} ({formatVnd(art.attributedRevenue)})
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono tabular-nums text-secondary">
                      {art.areaBookings} ({formatVnd(art.areaRevenue)})
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {seo.articles.length > 8 ? (
              <p className="text-right text-micro text-secondary">
                Đang hiển thị 8/{seo.articles.length} bài viết.
              </p>
            ) : null}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Hiệu quả chương trình Giới thiệu bạn bè (Referral)"
        description="Thống kê lượt click link giới thiệu, đăng ký mới và voucher thưởng đã cấp toàn sàn (số liệu toàn thời gian)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">Toàn thời gian</Badge>
            <Badge variant="success" icon={<Gift className="h-3.5 w-3.5" strokeWidth={1.75} />}>
              Thưởng 50.000 đ / lượt
            </Badge>
          </div>
        }
      >
        {referralQuery.isLoading ? (
          <Skeleton className="h-52 w-full" rounded="lg" />
        ) : referralQuery.isError ? (
          <EmptyState
            title="Không thể tải thống kê giới thiệu"
            description={getApiErrorMessage(referralQuery.error, 'Vui lòng thử lại sau.')}
            action={
              <Button variant="booking" onClick={() => void referralQuery.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : !referral ? null : (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              <StatCard
                surface="subtle"
                label="Tổng mã giới thiệu"
                value={referral.summary.totalLinks}
              />
              <StatCard
                surface="subtle"
                label="Tổng lượt nhấp"
                value={referral.summary.totalClicks}
              />
              <StatCard
                surface="subtle"
                label="Đăng ký mới"
                value={referral.summary.totalRegistered}
                tone="booking"
              />
              <StatCard
                surface="subtle"
                label="Đã nhận voucher"
                value={referral.summary.totalRewarded}
                tone="shop"
              />
              <StatCard
                surface="subtle"
                label="Tỷ lệ chuyển đổi"
                value={`${referral.summary.conversionRatePercent}%`}
                tone="booking"
              />
            </div>

            {referral.topReferrers.length === 0 ? (
              <p className="text-micro text-secondary">
                Chưa có người dùng nào phát sinh lượt giới thiệu.
              </p>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Mã giới thiệu</TableHeaderCell>
                    <TableHeaderCell>Người giới thiệu</TableHeaderCell>
                    <TableHeaderCell>Lượt nhấp</TableHeaderCell>
                    <TableHeaderCell>Đăng ký</TableHeaderCell>
                    <TableHeaderCell>Đã nhận thưởng</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {referral.topReferrers.map((item) => (
                    <TableRow key={item.linkId}>
                      <TableCell className="whitespace-nowrap font-mono font-bold text-booking">
                        {item.code}
                      </TableCell>
                      <TableCell>
                        <p className="font-bold text-primary">{item.user.fullName}</p>
                        <p className="text-micro text-secondary">{item.user.email}</p>
                      </TableCell>
                      <TableCell className="font-mono tabular-nums">
                        {item.clickCount}
                      </TableCell>
                      <TableCell className="font-mono font-bold tabular-nums text-primary">
                        {item.registeredCount}
                      </TableCell>
                      <TableCell className="font-mono font-bold tabular-nums text-shop">
                        {item.rewardedCount}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        )}
      </SectionCard>
    </div>
  )
}
