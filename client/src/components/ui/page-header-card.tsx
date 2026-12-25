import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export interface PageHeaderCardProps {
  title: string
  description?: string
  headingSize?: 'h1' | 'h2'
  icon?: ReactNode
  badge?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  className?: string
}

export function PageHeaderCard({
  title,
  description,
  headingSize = 'h2',
  icon,
  badge,
  actions,
  children,
  className,
}: PageHeaderCardProps) {
  return (
    <section
      className={cn(
        'flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6',
        className,
      )}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {icon ? (
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-booking-soft text-booking">
              {icon}
            </span>
          ) : null}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1
                className={cn(
                  'font-bold text-primary',
                  headingSize === 'h1' ? 'text-h2 sm:text-h1' : 'text-h2',
                )}
              >
                {title}
              </h1>
              {badge}
            </div>
            {description ? (
              <p className="mt-1 text-micro text-secondary">{description}</p>
            ) : null}
          </div>
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
            {actions}
          </div>
        ) : null}
      </div>
      {children}
    </section>
  )
}
