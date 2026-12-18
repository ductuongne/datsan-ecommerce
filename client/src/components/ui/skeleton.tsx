import { cn } from '@/lib/cn'

export interface SkeletonProps {
  className?: string
  rounded?: 'md' | 'lg'
}

export function Skeleton({ className, rounded = 'md' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'bg-surface-muted',
        rounded === 'lg' ? 'rounded-lg' : 'rounded-md',
        className,
      )}
    />
  )
}
