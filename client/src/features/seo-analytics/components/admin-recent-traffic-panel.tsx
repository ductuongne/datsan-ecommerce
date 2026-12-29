'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, RefreshCw, Search } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Pagination,
  SectionCard,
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
import { formatDateTimeVi } from '@/lib/format'
import { useDebounce } from '@/hooks/use-debounce'
import { getRecentTrafficEvents } from '../services/analytics.service'
import type { EventType } from '@/types/analytics'

interface AdminRecentTrafficPanelProps {
  from: string
  to: string
  cacheKey: string
  utmSource?: string
  deviceType?: string
}

const EVENT_TYPE_LABELS: Record<EventType, string> = {
  PAGE_VIEW: 'Truy cập trang',
  SEARCH_VENUE: 'Tìm sân',
  VIEW_VENUE: 'Xem cụm sân',
  VIEW_PRODUCT: 'Xem sản phẩm',
  CLICK_REFERRAL: 'Nhấp giới thiệu',
  ADD_TO_CART: 'Thêm giỏ / Chọn giờ',
  BEGIN_CHECKOUT: 'Bắt đầu thanh toán',
  BOOKING_CREATED: 'Đặt sân thành công',
  PURCHASE: 'Mua hàng thành công',
}

const EVENT_TYPE_OPTIONS = [
  { value: '', label: 'Tất cả hành động' },
  { value: 'PAGE_VIEW', label: 'Truy cập trang (PAGE_VIEW)' },
  { value: 'VIEW_PRODUCT', label: 'Xem sản phẩm (VIEW_PRODUCT)' },
  { value: 'VIEW_VENUE', label: 'Xem cụm sân (VIEW_VENUE)' },
  { value: 'ADD_TO_CART', label: 'Thêm giỏ / Chọn giờ' },
  { value: 'BEGIN_CHECKOUT', label: 'Bắt đầu thanh toán' },
  { value: 'BOOKING_CREATED', label: 'Đặt sân thành công' },
  { value: 'PURCHASE', label: 'Mua hàng thành công' },
] as const

const PLATFORM_LABELS: Record<string, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  threads: 'Threads',
  zalo: 'Zalo',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  telegram: 'Telegram',
  x: 'X (Twitter)',
  linkedin: 'LinkedIn',
  reddit: 'Reddit',
  pinterest: 'Pinterest',
  discord: 'Discord',
  whatsapp: 'WhatsApp',
  line: 'LINE',
  viber: 'Viber',
  wechat: 'WeChat',
  snapchat: 'Snapchat',
  google: 'Google',
  coccoc: 'Cốc Cốc',
  bing: 'Bing',
  yahoo: 'Yahoo',
  duckduckgo: 'DuckDuckGo',
  baidu: 'Baidu',
  yandex: 'Yandex',
  brave: 'Brave Search',
  chatgpt: 'ChatGPT',
  gemini: 'Gemini',
  perplexity: 'Perplexity',
  claude: 'Claude',
  copilot: 'Copilot',
  gmail: 'Gmail',
  referral: 'Referral',
  direct: 'Direct (Trực tiếp)',
}

const GREEN_BADGE_PLATFORMS = new Set([
  'facebook',
  'zalo',
  'google',
  'coccoc',
  'bing',
  'whatsapp',
  'line',
  'wechat',
  'telegram',
  'gemini',
  'chatgpt',
])

const SHOP_BADGE_PLATFORMS = new Set([
  'instagram',
  'youtube',
  'tiktok',
  'threads',
  'pinterest',
  'reddit',
  'snapchat',
  'gmail',
])

function getPlatformBadgeVariant(platform: string): 'success' | 'shop' | 'neutral' {
  if (GREEN_BADGE_PLATFORMS.has(platform)) return 'success'
  if (SHOP_BADGE_PLATFORMS.has(platform)) return 'shop'
  return 'neutral'
}

export function AdminRecentTrafficPanel(props: AdminRecentTrafficPanelProps) {
  return (
    <AdminRecentTrafficPanelInner
      key={`${props.cacheKey}:${props.utmSource ?? ''}:${props.deviceType ?? ''}`}
      {...props}
    />
  )
}

function AdminRecentTrafficPanelInner({
  from,
  to,
  cacheKey,
  utmSource,
  deviceType,
}: AdminRecentTrafficPanelProps) {
  const [eventType, setEventType] = useState<EventType | ''>('')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [page, setPage] = useState(1)

  const recentQuery = useQuery({
    queryKey: [
      'admin',
      'analytics',
      'recent-events',
      cacheKey,
      utmSource ?? '',
      deviceType ?? '',
      eventType,
      debouncedSearch,
      page,
    ],
    queryFn: () =>
      getRecentTrafficEvents({
        from,
        to,
        utmSource: utmSource || undefined,
        deviceType: deviceType || undefined,
        eventType: eventType || undefined,
        search: debouncedSearch || undefined,
        page,
        limit: 15,
      }),
  })

  const items = recentQuery.data?.data ?? []
  const meta = recentQuery.data?.meta

  return (
    <SectionCard
      title="Nhật ký Traffic Vào gần đây (Inbound Log)"
      description="Kiểm chứng trực tiếp từng lượt khách truy cập từ Facebook, Zalo, Google, TikTok... vào link sản phẩm, cụm sân hoặc bài viết nào."
      actions={
        <Button
          type="button"
          variant="secondary"
          disabled={recentQuery.isFetching}
          onClick={() => void recentQuery.refetch()}
          leftIcon={<RefreshCw className="h-4 w-4" strokeWidth={1.75} />}
        >
          {recentQuery.isFetching ? 'Đang làm mới...' : 'Làm mới'}
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-secondary"
            strokeWidth={1.75}
          />
          <input
            type="text"
            aria-label="Tìm theo đường dẫn sản phẩm hoặc trang"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Lọc theo link (VD: /shop/product/ hoặc /san/)..."
            className="h-11 w-full rounded-md border border-outline bg-surface pr-3 pl-9 text-body text-primary placeholder:text-secondary"
          />
        </div>
        <Select
          aria-label="Lọc theo loại hành động"
          value={eventType}
          onChange={(e) => {
            setEventType(e.target.value as EventType | '')
            setPage(1)
          }}
          options={EVENT_TYPE_OPTIONS}
        />
      </div>

      {recentQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : recentQuery.isError ? (
        <EmptyState
          title="Không thể tải nhật ký truy cập"
          description={getApiErrorMessage(recentQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="booking" onClick={() => void recentQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <p className="text-micro text-secondary">
          Chưa có lượt truy cập nào khớp bộ lọc trong khoảng thời gian đã chọn.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Thời gian</TableHeaderCell>
                <TableHeaderCell>Nền tảng vào</TableHeaderCell>
                <TableHeaderCell>Hành động</TableHeaderCell>
                <TableHeaderCell>Sản phẩm / Link truy cập</TableHeaderCell>
                <TableHeaderCell>Thiết bị</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((item) => {
                const isSafeInternalPath = /^\/(?![/\\])/.test(item.pageUrl)
                return (
                  <TableRow key={item.id}>
                    <TableCell className="whitespace-nowrap font-mono tabular-nums text-secondary">
                      {formatDateTimeVi(item.createdAt)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={getPlatformBadgeVariant(item.platform)}>
                          {PLATFORM_LABELS[item.platform] ?? item.platform}
                        </Badge>
                        {item.utmMedium ? (
                          <span className="font-mono text-micro text-secondary">
                            {item.utmMedium}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Badge variant="neutral">
                        {EVENT_TYPE_LABELS[item.eventType] ?? item.eventType}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-sm">
                      {item.targetName ? (
                        <p className="line-clamp-1 font-bold text-primary">
                          {item.targetName}
                        </p>
                      ) : null}
                      {isSafeInternalPath ? (
                        <Link
                          href={item.pageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-full items-center gap-1 font-mono text-micro text-booking hover:underline"
                        >
                          <span className="truncate">{item.pageUrl}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                        </Link>
                      ) : (
                        <span className="block truncate font-mono text-micro text-secondary">
                          {item.pageUrl}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono text-micro text-secondary">
                      {item.deviceType ?? '-'}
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
        </div>
      )}
    </SectionCard>
  )
}
