import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Main answers the card in front of you, plain is every other choice, ink deletes (docs/design.md §7). */
type Kind = 'main' | 'plain' | 'ink'
const LOOK: Record<Kind, string> = { main: 'btn btn-main', plain: 'btn', ink: 'btn btn-ink' }

export function Button({ kind = 'plain', keys, className, children, ...props }: ComponentProps<'button'> & { kind?: Kind; keys?: string }) {
  return (
    <button type="button" className={cn(LOOK[kind], className)} {...props}>
      {children}
      {keys && <kbd aria-hidden="true">{keys}</kbd>}
    </button>
  )
}

/** The pointer in a white tile that turns into an arrow. */
export const Knob = () => (
  <i aria-hidden="true">
    <svg viewBox="-20 -20 40 40">
      <g className="needle">
        <path className="sh" d="M0 9V-11" />
        <path className="wg" d="M0 -11L-5.6 -5.4" />
        <path className="wg" d="M0 -11L5.6 -5.4" />
      </g>
    </svg>
  </i>
)

/** The one step that moves you on. At most one on a screen. */
export const Call = ({ className, children, ...props }: ComponentProps<'button'>) => (
  <button type="button" className={cn('call', className)} {...props}>
    <span>{children}</span>
    <Knob />
  </button>
)
export const CallLink = ({ className, children, ...props }: ComponentProps<'a'> & { children: ReactNode }) => (
  <a className={cn('call', className)} {...props}>
    <span>{children}</span>
    <Knob />
  </a>
)
