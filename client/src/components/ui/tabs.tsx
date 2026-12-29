'use client'

import { useRef, type KeyboardEvent } from 'react'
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
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const activeClass =
    accent === 'shop' ? 'bg-shop text-on-brand' : 'bg-booking text-on-brand'

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (items.length === 0) return
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % items.length
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + items.length) % items.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = items.length - 1

    if (nextIndex === null) return
    event.preventDefault()
    const nextItem = items[nextIndex]
    if (nextItem) {
      onChange(nextItem.value)
      tabRefs.current[nextIndex]?.focus()
    }
  }

  return (
    <div
      role="tablist"
      className={cn('inline-flex flex-wrap gap-2 rounded-lg bg-surface-subtle p-1', className)}
    >
      {items.map((item, index) => {
        const isActive = item.value === value
        return (
          <button
            key={item.value}
            ref={(el) => {
              tabRefs.current[index] = el
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(item.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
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
