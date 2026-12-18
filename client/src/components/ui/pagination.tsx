'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/cn'

export interface PaginationProps {
  page: number
  totalPages: number
  onPageChange: (page: number) => void
  className?: string
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
  className,
}: PaginationProps) {
  if (totalPages <= 1) return null

  const pages: number[] = []
  const start = Math.max(1, page - 2)
  const end = Math.min(totalPages, page + 2)
  for (let p = start; p <= end; p += 1) {
    pages.push(p)
  }

  return (
    <nav
      aria-label="Phân trang"
      className={cn('flex flex-wrap items-center justify-center gap-2', className)}
    >
      <button
        type="button"
        aria-label="Trang trước"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className={cn(
          'inline-flex h-11 min-w-11 items-center justify-center rounded-md bg-surface-muted px-3 text-label font-bold text-primary',
          page <= 1 ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-surface-muted-hover',
        )}
      >
        <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
      </button>

      {pages.map((p) => {
        const isCurrent = p === page
        return (
          <button
            key={p}
            type="button"
            aria-current={isCurrent ? 'page' : undefined}
            onClick={() => onPageChange(p)}
            className={cn(
              'inline-flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-md px-3 font-mono text-label font-bold tabular-nums',
              isCurrent
                ? 'bg-booking text-on-brand'
                : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
            )}
          >
            {p}
          </button>
        )
      })}

      <button
        type="button"
        aria-label="Trang sau"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
        className={cn(
          'inline-flex h-11 min-w-11 items-center justify-center rounded-md bg-surface-muted px-3 text-label font-bold text-primary',
          page >= totalPages
            ? 'cursor-not-allowed opacity-60'
            : 'cursor-pointer hover:bg-surface-muted-hover',
        )}
      >
        <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
      </button>
    </nav>
  )
}
