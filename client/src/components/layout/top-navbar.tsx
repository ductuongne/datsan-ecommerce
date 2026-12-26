'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LogOut, Menu, ShoppingBag, User, X } from 'lucide-react'
import { getButtonClassName } from '@/components/ui/button'
import { useLogout, useMe } from '@/features/identity/hooks/use-auth'
import { useCart } from '@/features/marketplace/hooks/use-cart'
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'

interface NavLinkItem {
  href: string
  label: string
  accent?: 'booking' | 'shop'
}

const PUBLIC_NAV_LINKS: readonly NavLinkItem[] = [
  { href: '/san', label: 'Tìm sân', accent: 'booking' },
  { href: '/keo', label: 'Ghép kèo', accent: 'booking' },
  { href: '/shop', label: 'Cửa hàng', accent: 'shop' },
  { href: '/blog', label: 'Blog' },
]

export function TopNavbar() {
  const pathname = usePathname()
  const router = useRouter()
  const { showToast } = useToast()
  const [mobileOpen, setMobileOpen] = useState(false)

  const { data: user } = useMe()
  const logoutMutation = useLogout()

  const { data: cartData } = useCart()

  const cartCount = cartData?.totalQuantity ?? 0

  const isActive = (href: string) =>
    pathname === href || (href !== '/' && pathname.startsWith(`${href}/`))

  const handleLogout = async () => {
    try {
      await logoutMutation.mutateAsync()
      setMobileOpen(false)
      router.push('/')
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Không thể đăng xuất lúc này'), 'error')
    }
  }

  return (
    <header className="sticky top-0 z-40 h-16 bg-surface shadow-xs">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4">
        <div className="flex min-w-0 items-center gap-6">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-h2 font-bold text-primary">
            <svg
              width="34"
              height="34"
              viewBox="0 0 34 34"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="34" height="34" rx="8" fill="#047857" />
              <rect x="7" y="9" width="20" height="16" rx="2" stroke="#FFFFFF" strokeWidth="2" />
              <line x1="17" y1="9" x2="17" y2="25" stroke="#FFFFFF" strokeWidth="2" />
              <circle cx="17" cy="17" r="3" stroke="#FFFFFF" strokeWidth="2" />
            </svg>
            <span>DatSanVN</span>
          </Link>

          <nav aria-label="Điều hướng chính" className="hidden items-center gap-1 lg:flex">
            {PUBLIC_NAV_LINKS.map((item) => {
              const active = isActive(item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'inline-flex h-11 shrink-0 items-center whitespace-nowrap rounded-md px-3.5 text-body-bold font-bold',
                    active
                      ? item.accent === 'shop'
                        ? 'bg-shop-soft text-shop'
                        : 'bg-booking-soft text-booking'
                      : 'text-primary hover:bg-surface-subtle',
                  )}
                >
                  {item.label}
                </Link>
              )
            })}
          </nav>
        </div>

        <div className="hidden shrink-0 items-center gap-2 lg:flex">
          <Link
            href="/shop/cart"
            aria-label="Giỏ hàng"
            className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-primary hover:bg-surface-subtle"
          >
            <ShoppingBag className="h-5 w-5" strokeWidth={1.75} />
            {cartCount > 0 ? (
              <span className="absolute top-1.5 right-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-shop px-1 font-mono text-[11px] font-bold tabular-nums text-on-brand">
                {cartCount}
              </span>
            ) : null}
          </Link>

          {user ? (
            <>
              {user.role === 'PARTNER' ? (
                <Link
                  href="/partner/dashboard"
                  className={getButtonClassName({ variant: 'secondary', className: 'shrink-0 whitespace-nowrap' })}
                >
                  Cổng Đối tác
                </Link>
              ) : null}
              {user.role === 'ADMIN' ? (
                <Link
                  href="/admin/dashboard"
                  className={getButtonClassName({ variant: 'secondary', className: 'shrink-0 whitespace-nowrap' })}
                >
                  Quản trị
                </Link>
              ) : null}
              <Link
                href="/tai-khoan"
                className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-md bg-surface-subtle px-3 text-label font-bold text-primary hover:bg-surface-muted"
              >
                <User className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
                <span className="max-w-28 truncate">{user.fullName}</span>
                <span className="font-mono text-micro font-bold tabular-nums text-booking">
                  {formatVnd(user.walletBalance)}
                </span>
              </Link>
              <button
                type="button"
                aria-label="Đăng xuất"
                disabled={logoutMutation.isPending}
                onClick={handleLogout}
                className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md bg-surface-muted text-primary hover:bg-surface-muted-hover"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </>
          ) : (
            <>
              <Link href="/register" className={getButtonClassName({ variant: 'ghost', className: 'shrink-0 whitespace-nowrap' })}>
                Đăng ký
              </Link>
              <Link href="/login" className={getButtonClassName({ variant: 'booking', className: 'shrink-0 whitespace-nowrap' })}>
                Đăng nhập
              </Link>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 lg:hidden">
          <Link
            href="/shop/cart"
            aria-label="Giỏ hàng"
            className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-primary hover:bg-surface-subtle"
          >
            <ShoppingBag className="h-5 w-5" strokeWidth={1.75} />
            {cartCount > 0 ? (
              <span className="absolute top-1.5 right-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-shop px-1 font-mono text-[11px] font-bold tabular-nums text-on-brand">
                {cartCount}
              </span>
            ) : null}
          </Link>

          <button
            type="button"
            aria-label={mobileOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md bg-surface-muted text-primary hover:bg-surface-muted-hover"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" strokeWidth={1.75} />
            ) : (
              <Menu className="h-5 w-5" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <div
          className="fixed inset-0 top-16 z-40 bg-primary/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        >
          <div
            className="flex max-h-[calc(100dvh-4rem)] flex-col gap-2 overflow-y-auto bg-surface p-4 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            {PUBLIC_NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'flex h-11 items-center rounded-md px-3 text-body-bold font-bold',
                  isActive(item.href)
                    ? item.accent === 'shop'
                      ? 'bg-shop-soft text-shop'
                      : 'bg-booking-soft text-booking'
                    : 'bg-surface-subtle text-primary',
                )}
              >
                {item.label}
              </Link>
            ))}
            <div className="mt-2 flex flex-col gap-2">
              <Link
                href="/shop/cart"
                onClick={() => setMobileOpen(false)}
                className={getButtonClassName({ variant: 'secondary' })}
              >
                Giỏ hàng{cartCount > 0 ? ` (${cartCount})` : ''}
              </Link>
              {user ? (
                <>
                  {user.role === 'PARTNER' ? (
                    <Link
                      href="/partner/dashboard"
                      onClick={() => setMobileOpen(false)}
                      className={getButtonClassName({ variant: 'secondary' })}
                    >
                      Cổng Đối tác
                    </Link>
                  ) : null}
                  {user.role === 'ADMIN' ? (
                    <Link
                      href="/admin/dashboard"
                      onClick={() => setMobileOpen(false)}
                      className={getButtonClassName({ variant: 'secondary' })}
                    >
                      Quản trị
                    </Link>
                  ) : null}
                  <Link
                    href="/tai-khoan"
                    onClick={() => setMobileOpen(false)}
                    className={getButtonClassName({ variant: 'secondary' })}
                  >
                    {user.fullName} ({formatVnd(user.walletBalance)})
                  </Link>
                  <button
                    type="button"
                    disabled={logoutMutation.isPending}
                    onClick={handleLogout}
                    className={getButtonClassName({ variant: 'danger' })}
                  >
                    Đăng xuất
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/register"
                    onClick={() => setMobileOpen(false)}
                    className={getButtonClassName({ variant: 'secondary' })}
                  >
                    Đăng ký
                  </Link>
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className={getButtonClassName({ variant: 'booking', size: 'cta' })}
                  >
                    Đăng nhập
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </header>
  )
}
