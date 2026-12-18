import { forwardRef, useId, type TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  microText?: string
  error?: string
  containerClassName?: string
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, microText, error, id, className, containerClassName, rows = 4, ...props },
  ref,
) {
  const generatedId = useId()
  const textareaId = id ?? generatedId
  const messageId = `${textareaId}-desc`

  return (
    <div className={cn('flex flex-col gap-2', containerClassName)}>
      {label ? (
        <label htmlFor={textareaId} className="text-label font-bold text-primary">
          {label}
        </label>
      ) : null}
      <textarea
        ref={ref}
        id={textareaId}
        rows={rows}
        aria-invalid={Boolean(error)}
        aria-describedby={error || microText ? messageId : undefined}
        className={cn(
          'w-full rounded-md border bg-surface p-3 text-body text-primary placeholder:text-secondary',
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
