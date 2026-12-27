'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BarChart3,
  CalendarDays,
  CreditCard,
  FileText,
  FolderTree,
  Gift,
  LayoutDashboard,
  MapPin,
  Menu,
  MessageSquare,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  ShieldAlert,
  ShoppingBag,
  Star,
  Store,
  Ticket,
  User,
  Users,
  X,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { getUnreadSummary } from '@/features/engage-promo/services/chat.service'
import { cn } from '@/lib/cn'

export type SidebarRole = 'USER' | 'PARTNER' | 'ADMIN'

interface SidebarItem {
  href: string
  label: string
  icon: ReactNode
}

interface SidebarGroup {
  title: string
  items: readonly SidebarItem[]
}

const USER_GROUPS: readonly SidebarGroup[] = [
  {
    title: 'Tài khoản của tôi',
    items: [
      { href: '/tai-khoan', label: 'Hồ sơ & Ví', icon: <User className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/tai-khoan/bookings', label: 'Lịch đặt sân', icon: <CalendarDays className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/tai-khoan/orders', label: 'Đơn hàng', icon: <ShoppingBag className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/tai-khoan/vouchers', label: 'Ví voucher', icon: <Ticket className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/tai-khoan/referral', label: 'Giới thiệu bạn bè', icon: <Gift className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/tai-khoan/messages', label: 'Tin nhắn', icon: <MessageSquare className="h-4 w-4" strokeWidth={1.75} /> },
    ],
  },
]

const PARTNER_GROUPS: readonly SidebarGroup[] = [
  {
    title: 'Vận hành sân',
    items: [
      { href: '/partner/dashboard', label: 'Tổng quan', icon: <LayoutDashboard className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/partner/venues', label: 'Cụm sân', icon: <MapPin className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/partner/bookings', label: 'Lịch đặt sân', icon: <CalendarDays className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/partner/checkin', label: 'Check-in QR', icon: <QrCode className="h-4 w-4" strokeWidth={1.75} /> },
    ],
  },
  {
    title: 'Cửa hàng & CSKH',
    items: [
      { href: '/partner/shop', label: 'Gian hàng', icon: <Store className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/partner/products', label: 'Sản phẩm', icon: <Package className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/partner/orders', label: 'Đơn hàng', icon: <ShoppingBag className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/partner/vouchers', label: 'Khuyến mãi', icon: <Ticket className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/partner/reviews', label: 'Đánh giá', icon: <Star className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/partner/messages', label: 'Tin nhắn', icon: <MessageSquare className="h-4 w-4" strokeWidth={1.75} /> },
    ],
  },
]

const ADMIN_GROUPS: readonly SidebarGroup[] = [
  {
    title: 'Phân tích & Giám sát',
    items: [
      { href: '/admin/dashboard', label: 'Tổng quan BI', icon: <BarChart3 className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/admin/security', label: 'Nhật ký bảo mật', icon: <ShieldAlert className="h-4 w-4" strokeWidth={1.75} /> },
    ],
  },
  {
    title: 'Quản trị sàn',
    items: [
      { href: '/admin/users', label: 'Người dùng', icon: <Users className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/admin/venues', label: 'Cụm sân', icon: <MapPin className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/admin/shops', label: 'Cửa hàng', icon: <Store className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/admin/categories', label: 'Danh mục', icon: <FolderTree className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/admin/products', label: 'Sản phẩm', icon: <Package className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/admin/bookings', label: 'Lịch đặt sân', icon: <CalendarDays className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/admin/payments', label: 'Giao dịch & Đối soát', icon: <CreditCard className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/admin/orders', label: 'Đơn hàng', icon: <ShoppingBag className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/admin/vouchers', label: 'Khuyến mãi', icon: <Ticket className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/admin/reviews', label: 'Đánh giá', icon: <Star className="h-4 w-4" strokeWidth={1.75} /> },
      { href: '/admin/blog', label: 'Bài viết SEO', icon: <FileText className="h-4 w-4" strokeWidth={1.75} /> },
    ],
  },
]

const ROLE_TITLES: Record<SidebarRole, string> = {
  USER: 'Tài khoản cá nhân',
  PARTNER: 'Cổng Đối tác',
  ADMIN: 'Quản trị sàn',
}

function getGroupsByRole(role: SidebarRole): readonly SidebarGroup[] {
  if (role === 'PARTNER') return PARTNER_GROUPS
  if (role === 'ADMIN') return ADMIN_GROUPS
  return USER_GROUPS
}

export interface RoleSidebarProps {
  role: SidebarRole
  mobileOpen?: boolean
  onMobileOpenChange?: (open: boolean) => void
  hideMobileTrigger?: boolean
}

export function RoleSidebar({
  role,
  mobileOpen: controlledMobileOpen,
  onMobileOpenChange,
  hideMobileTrigger = false,
}: RoleSidebarProps) {
  const pathname = usePathname()
  const [internalMobileOpen, setInternalMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  const isControlled = controlledMobileOpen !== undefined
  const mobileOpen = isControlled ? controlledMobileOpen : internalMobileOpen
  const setMobileOpen = (next: boolean) => {
    if (!isControlled) setInternalMobileOpen(next)
    onMobileOpenChange?.(next)
  }

  const unreadQuery = useQuery({
    queryKey: ['chats', 'unread'],
    queryFn: getUnreadSummary,
    enabled: role === 'USER' || role === 'PARTNER',
    staleTime: 30_000,
    retry: false,
  })

  const unreadCount =
    role === 'USER'
      ? (unreadQuery.data?.customerUnread ?? 0)
      : role === 'PARTNER'
        ? (unreadQuery.data?.partnerUnread ?? 0)
        : 0

  const groups = getGroupsByRole(role)
  const rootHref = groups[0]?.items[0]?.href ?? '/'
  const isPortal = role === 'PARTNER' || role === 'ADMIN'

  const isActive = (href: string) => {
    if (href === rootHref) {
      return pathname === href
    }
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  const renderNavContent = (isCollapsed: boolean, showHeader: boolean) => (
    <div className="flex flex-col gap-5">
      {showHeader ? (
        <div
          className={cn(
            'flex items-center pt-1',
            isCollapsed ? 'justify-center' : 'justify-between px-3',
          )}
        >
          {!isCollapsed ? (
            <span className="text-body-bold font-bold text-primary">{ROLE_TITLES[role]}</span>
          ) : null}
          <button
            type="button"
            aria-label={isCollapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
            title={isCollapsed ? 'Mở rộng' : 'Thu gọn'}
            onClick={() => setCollapsed((prev) => !prev)}
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md text-secondary hover:bg-surface-subtle hover:text-primary"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>
        </div>
      ) : null}

      {groups.map((group) => (
        <div key={group.title} className="flex flex-col gap-1">
          {!isCollapsed ? (
            <p className="px-3 pb-1 text-micro font-bold uppercase tracking-wider text-secondary">
              {group.title}
            </p>
          ) : null}
          <nav aria-label={group.title} className="flex flex-col gap-1">
            {group.items.map((item) => {
              const active = isActive(item.href)
              const showUnreadBadge =
                (item.href === '/tai-khoan/messages' ||
                  item.href === '/partner/messages') &&
                unreadCount > 0
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={isCollapsed ? item.label : undefined}
                  aria-label={isCollapsed ? item.label : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    'relative flex h-11 items-center rounded-md text-label font-bold',
                    isCollapsed ? 'justify-center px-0' : 'gap-3 px-3',
                    active
                      ? 'bg-booking-soft text-booking'
                      : 'text-primary hover:bg-surface-subtle',
                  )}
                >
                  {active ? (
                    <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-booking" />
                  ) : null}
                  <span className="shrink-0">{item.icon}</span>
                  {!isCollapsed ? (
                    <span className="flex-1 truncate">{item.label}</span>
                  ) : null}
                  {showUnreadBadge ? (
                    <span
                      className={cn(
                        'inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-shop px-1.5 font-mono text-[11px] font-bold tabular-nums text-on-brand',
                        isCollapsed ? 'absolute top-1 right-1' : 'shrink-0',
                      )}
                    >
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  ) : null}
                </Link>
              )
            })}
          </nav>
        </div>
      ))}
    </div>
  )

  return (
    <>
      {!hideMobileTrigger ? (
        <div className="flex items-center justify-between rounded-lg bg-surface p-3 lg:hidden">
          <span className="text-body-bold font-bold text-primary">{ROLE_TITLES[role]}</span>
          <button
            type="button"
            aria-label="Mở menu quản trị"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md bg-surface-muted text-primary hover:bg-surface-muted-hover"
          >
            <Menu className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </div>
      ) : null}

      <aside
        className={cn(
          'hidden shrink-0 bg-surface lg:block',
          collapsed ? 'w-[4.5rem] px-3 py-4' : 'w-64 p-4',
          isPortal
            ? 'lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:rounded-none'
            : 'rounded-lg',
        )}
      >
        {renderNavContent(collapsed, true)}
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-[1220] flex bg-primary/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="h-full w-72 max-w-[85vw] overflow-y-auto bg-surface p-4 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <span className="text-h2 font-bold text-primary">{ROLE_TITLES[role]}</span>
              <button
                type="button"
                aria-label="Đóng menu quản trị"
                onClick={() => setMobileOpen(false)}
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md bg-surface-muted text-primary hover:bg-surface-muted-hover"
              >
                <X className="h-5 w-5" strokeWidth={1.75} />
              </button>
            </div>
            {renderNavContent(false, false)}
          </aside>
        </div>
      ) : null}
    </>
  )
}
