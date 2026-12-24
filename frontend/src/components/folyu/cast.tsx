import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Length of the shadow in pixels: 8 when nothing is late, 70 at five weeks. */
export const castLength = (daysLate: number) => Math.round(8 + (62 * Math.min(Math.max(daysLate, 0), 35)) / 35)

/** The one thing on the screen that stands up. The later the invoice, the lower the sun and the longer the shadow. */
export const Cast = ({ days, className, children, as: Tag = 'div' }: { days: number; className?: string; children: ReactNode; as?: 'div' | 'li' }) => (
  <Tag className={cn('cast', className)} style={{ '--len': castLength(days) } as React.CSSProperties}>
    {children}
  </Tag>
)
