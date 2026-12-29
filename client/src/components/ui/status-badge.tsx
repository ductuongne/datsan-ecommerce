import { Badge, type BadgeVariant } from './badge'

export type StatusDomain =
  | 'venue'
  | 'shop'
  | 'product'
  | 'article'
  | 'user'
  | 'payment'
  | 'order'
  | 'return'
  | 'booking'
  | 'chat'

interface StatusMeta {
  label: string
  variant: BadgeVariant
}

const STATUS_MAPS: Record<StatusDomain, Record<string, StatusMeta>> = {
  venue: {
    PENDING: { label: 'Chờ duyệt', variant: 'neutral' },
    ACTIVE: { label: 'Đang hoạt động', variant: 'success' },
    SUSPENDED: { label: 'Tạm ngưng', variant: 'error' },
    REJECTED: { label: 'Từ chối', variant: 'error' },
  },
  shop: {
    PENDING: { label: 'Chờ duyệt', variant: 'neutral' },
    ACTIVE: { label: 'Đang hoạt động', variant: 'success' },
    SUSPENDED: { label: 'Tạm ngưng', variant: 'error' },
  },
  product: {
    ACTIVE: { label: 'Đang bán', variant: 'success' },
    OUT_OF_STOCK: { label: 'Hết hàng', variant: 'neutral' },
    HIDDEN: { label: 'Đang ẩn', variant: 'error' },
  },
  article: {
    PUBLISHED: { label: 'Đã xuất bản', variant: 'success' },
    DRAFT: { label: 'Bản nháp', variant: 'neutral' },
    ARCHIVED: { label: 'Lưu trữ', variant: 'neutral' },
  },
  user: {
    ACTIVE: { label: 'Hoạt động', variant: 'success' },
    BANNED: { label: 'Đã khóa', variant: 'error' },
  },
  payment: {
    PENDING: { label: 'Chờ thanh toán', variant: 'neutral' },
    PAID: { label: 'Đã thanh toán', variant: 'success' },
    FAILED: { label: 'Thất bại', variant: 'error' },
    REFUNDED: { label: 'Đã hoàn tiền', variant: 'shop' },
  },
  order: {
    PENDING: { label: 'Chờ xử lý', variant: 'neutral' },
    CONFIRMED: { label: 'Đã xác nhận', variant: 'shop' },
    PREPARING: { label: 'Đang chuẩn bị', variant: 'shop' },
    SHIPPING: { label: 'Đang giao', variant: 'shop' },
    DELIVERED: { label: 'Đã giao hàng', variant: 'shop' },
    COMPLETED: { label: 'Hoàn thành', variant: 'success' },
    CANCELLED: { label: 'Đã hủy', variant: 'error' },
  },
  return: {
    PENDING: { label: 'Chờ duyệt', variant: 'neutral' },
    REFUNDED: { label: 'Đã hoàn tiền', variant: 'success' },
    REJECTED: { label: 'Từ chối', variant: 'error' },
    CANCELLED: { label: 'Đã hủy', variant: 'neutral' },
  },
  booking: {
    PENDING_HOLD: { label: 'Đang giữ chỗ', variant: 'neutral' },
    CONFIRMED: { label: 'Đã xác nhận', variant: 'success' },
    CHECKED_IN: { label: 'Đã check-in', variant: 'success' },
    COMPLETED: { label: 'Hoàn thành', variant: 'success' },
    CANCELLED: { label: 'Đã hủy', variant: 'error' },
  },
  chat: {
    OPEN: { label: 'Đang mở', variant: 'success' },
    CLOSED: { label: 'Đã đóng', variant: 'neutral' },
  },
}

export interface StatusBadgeProps {
  domain: StatusDomain
  status: string
  className?: string
}

export function StatusBadge({ domain, status, className }: StatusBadgeProps) {
  const meta = STATUS_MAPS[domain][status] ?? {
    label: status,
    variant: 'neutral' as BadgeVariant,
  }
  return (
    <Badge variant={meta.variant} className={className}>
      {meta.label}
    </Badge>
  )
}
