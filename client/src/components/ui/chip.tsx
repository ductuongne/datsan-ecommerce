import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean
}

export function Chip({
  selected = false,
  className,
  children,
  type = 'button',
  ...props
}: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        'inline-flex h-11 cursor-pointer items-center justify-center rounded-md px-4 text-label font-bold',
        selected
          ? 'bg-booking text-on-brand'
          : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
        props.disabled ? 'cursor-not-allowed opacity-60' : '',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}
