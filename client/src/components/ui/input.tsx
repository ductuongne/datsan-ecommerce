import { forwardRef, useId, type InputHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  microText?: string
  error?: string
  containerClassName?: string
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, microText, error, id, className, containerClassName, ...props },
  ref,
) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const messageId = `${inputId}-desc`

  return (
    <div className={cn('flex flex-col gap-2', containerClassName)}>
      {label ? (
        <label htmlFor={inputId} className="text-label font-bold text-primary">
          {label}
        </label>
      ) : null}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={Boolean(error)}
        aria-describedby={error || microText ? messageId : undefined}
        className={cn(
          'h-11 w-full rounded-md border bg-surface px-3 text-body text-primary placeholder:text-secondary',
          error ? 'border-error' : 'border-outline',
          props.disabled ? 'cursor-not-allowed bg-surface-muted opacity-60' : '',
          className,
        )}
        {...props}
      />
      {error ? (
        <p id={messageId} className="text-micro font-bold text-error">
          {error}
        </p>
      ) : microText ? (
        <p id={messageId} className="text-micro text-secondary">
          {microText}
        </p>
      ) : null}
    </div>
  )
})
