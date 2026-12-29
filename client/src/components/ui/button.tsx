import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type ButtonVariant = 'booking' | 'shop' | 'secondary' | 'danger' | 'ghost'
export type ButtonSize = 'md' | 'cta'

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  booking: 'bg-booking text-on-brand hover:bg-booking-hover',
  shop: 'bg-shop text-on-brand hover:bg-shop-hover',
  secondary: 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
  danger: 'bg-error text-on-brand hover:bg-error-hover',
  ghost: 'bg-transparent text-primary hover:bg-surface-muted',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: 'h-11 px-4 text-body-bold',
  cta: 'min-h-12 px-5 py-2.5 text-body-bold md:h-11 md:py-0',
}

export function getButtonClassName(options?: {
  variant?: ButtonVariant
  size?: ButtonSize
  disabled?: boolean
  className?: string
}): string {
  const variant = options?.variant ?? 'booking'
  const size = options?.size ?? 'md'
  return cn(
    'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md font-bold select-none',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    options?.disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
    options?.className,
  )
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  isLoading?: boolean
  loadingText?: string
  leftIcon?: ReactNode
}

export function Button({
  variant = 'booking',
  size = 'md',
  isLoading = false,
  loadingText = 'Đang xử lý...',
  leftIcon,
  disabled,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled || isLoading)

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={getButtonClassName({
        variant,
        size,
        disabled: isDisabled,
        className,
      })}
      {...props}
    >
      {!isLoading && leftIcon ? <span className="shrink-0">{leftIcon}</span> : null}
      <span>{isLoading ? loadingText : children}</span>
    </button>
  )
}
