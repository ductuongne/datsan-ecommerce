'use client'

import { cn } from '@/lib/cn'

export interface TabItem {
  value: string
  label: string
}

export interface TabsProps {
  items: readonly TabItem[]
  value: string
  onChange: (value: string) => void
  accent?: 'booking' | 'shop'
  className?: string
}

export function Tabs({
  items,
  value,
  onChange,
  accent = 'booking',
  className,
}: TabsProps) {
  const activeClass =
    accent === 'shop' ? 'bg-shop text-on-brand' : 'bg-booking text-on-brand'

  return (
    <div
      role="tablist"
      className={cn('inline-flex flex-wrap gap-2 rounded-lg bg-surface-subtle p-1', className)}
    >
      {items.map((item) => {
        const isActive = item.value === value
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.value)}
            className={cn(
              'inline-flex h-11 cursor-pointer items-center justify-center rounded-md px-4 text-label font-bold',
              isActive
                ? activeClass
                : 'bg-transparent text-primary hover:bg-surface-muted',
            )}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}
