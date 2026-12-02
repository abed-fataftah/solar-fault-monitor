import { cn } from './cn'

// shadcn skeleton with the shimmer removed: static, never pulses.
export type SkeletonProps = {
  /** `label` 60 × 12, `value` 96 × 26 (the value tile's two bars). */
  readonly size: 'label' | 'value'
  readonly className?: string
}

export function Skeleton({ size, className }: SkeletonProps) {
  return (
    <span
      data-slot="skeleton"
      aria-hidden="true"
      className={cn(
        'block bg-surface-raised',
        size === 'label' ? 'h-3 w-15 rounded-bar-sm' : 'h-[26px] w-24 rounded-bar',
        className,
      )}
    />
  )
}
