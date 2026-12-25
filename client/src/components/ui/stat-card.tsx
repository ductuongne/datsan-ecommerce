import type { ReactNode } from 'react'
import Link from 'next/link'
import { cn } from '@/lib/cn'

export type StatCardTone = 'primary' | 'booking' | 'shop' | 'error'

const VALUE_TONE_CLASSES: Record<StatCardTone, string> = {
  primary: 'text-primary',
  booking: 'text-booking',
  shop: 'text-shop',
  error: 'text-error',
}

export interface StatCardProps {
  label: string
  value: ReactNode
  subtext?: ReactNode
  icon?: ReactNode
  tone?: StatCardTone
  surface?: 'default' | 'subtle'
  href?: string
  className?: string
}

export function StatCard({
  label,
  value,
  subtext,
  icon,
  tone = 'primary',
  surface = 'default',
  href,
  className,
}: StatCardProps) {
  const cardClasses = cn(
    'flex flex-col justify-between gap-2 rounded-lg p-4 sm:p-6',
    surface === 'subtle' ? 'bg-surface-subtle' : 'bg-surface',
    href ? 'hover:bg-surface-subtle' : '',
    className,
  )

  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="text-label font-bold text-secondary">{label}</p>
        {icon ? <span className="shrink-0">{icon}</span> : null}
      </div>
      <p
        className={cn(
          'font-mono text-h2 font-bold tabular-nums sm:text-h1',
          VALUE_TONE_CLASSES[tone],
        )}
      >
        {value}
      </p>
      {subtext ? <div className="text-micro text-secondary">{subtext}</div> : null}
    </>
  )

  if (href) {
    return (
      <Link href={href} className={cardClasses}>
        {content}
      </Link>
    )
  }

  return <div className={cardClasses}>{content}</div>
}
