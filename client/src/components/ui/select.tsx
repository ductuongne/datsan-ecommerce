import { forwardRef, useId, type SelectHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export interface SelectOption {
  value: string
  label: string
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  microText?: string
  error?: string
  options?: readonly SelectOption[]
  placeholder?: string
  containerClassName?: string
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    label,
    microText,
    error,
    options,
    placeholder,
    id,
    className,
    containerClassName,
    children,
    ...props
  },
  ref,
) {
  const generatedId = useId()
  const selectId = id ?? generatedId
  const messageId = `${selectId}-desc`

  return (
    <div className={cn('flex flex-col gap-2', containerClassName)}>
      {label ? (
        <label htmlFor={selectId} className="text-label font-bold text-primary">
          {label}
        </label>
      ) : null}
      <select
        ref={ref}
        id={selectId}
        aria-invalid={Boolean(error)}
        aria-describedby={error || microText ? messageId : undefined}
        className={cn(
          'h-11 w-full rounded-md border bg-surface px-3 text-body text-primary',
          error ? 'border-error' : 'border-outline',
          props.disabled ? 'cursor-not-allowed bg-surface-muted opacity-60' : '',
          className,
        )}
        {...props}
      >
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options
          ? options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))
          : children}
      </select>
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
