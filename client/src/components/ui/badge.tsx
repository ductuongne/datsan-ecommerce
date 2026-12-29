import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type BadgeVariant = 'success' | 'neutral' | 'error' | 'shop'

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  success: 'bg-booking-soft text-booking',
  neutral: 'bg-surface-muted text-primary',
  error: 'bg-error-soft text-error',
  shop: 'bg-shop-soft text-shop',
}

export interface BadgeProps {
  variant?: BadgeVariant
  icon?: ReactNode
  children: ReactNode
  className?: string
}

export function Badge({
  variant = 'neutral',
  icon,
  children,
  className,
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-label font-bold',
        BADGE_CLASSES[variant],
        className,
      )}
    >
      {icon ? <span className="shrink-0">{icon}</span> : null}
      <span>{children}</span>
    </span>
  )
}
