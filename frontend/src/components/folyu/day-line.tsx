import { cn } from '@/lib/cn'
import type { DayLine as Line, Stop } from '@folyu/backend/use-cases/view'
import { shortDay } from '@folyu/shared/dates'
import { TONE_NAMES } from '@folyu/shared/types'
import { TONE_WEIGHT } from './tone'

/** From the due date to the last message, with today's sun on the line (docs/design.md §6). */
const said = (s: Stop, waits?: string) => {
  switch (s.state) {
    case 'sent':
      return `Went out on ${shortDay(s.day!)}`
    case 'skipped':
      return `You skipped it on ${shortDay(s.day!)}`
    case 'current':
      return waits ? `Next. ${waits}` : 'Next'
    case 'ahead':
      return waits ?? `Planned for ${shortDay(s.day!)}`
    case 'passed':
      return 'Not needed'
  }
}

export function DayLine({ line, waits, small }: { line: Line; waits?: Record<number, string>; small?: boolean }) {
  const last = line.stops.length
  const x = (i: number) => `${(i / last) * 100}%`
  const onADot = Math.abs(line.sun * last - Math.round(line.sun * last)) < 0.07
  return (
    <div className={cn('relative', small ? 'pt-3' : 'pt-5')}>
      <div className={cn('absolute inset-x-[7px] h-[3px] rounded-full bg-rest', small ? 'top-[18px]' : 'top-[27px]')} aria-hidden="true">
        <div className="absolute inset-y-0 left-0 rounded-full bg-foreground transition-[width] duration-[220ms]" style={{ width: `${line.sun * 100}%` }} />
        {line.sun > 0 && (
          <svg className={cn('absolute -ml-[9px] overflow-visible', onADot ? '-top-[17px]' : '-top-[11px]')} style={{ left: `${line.sun * 100}%` }} width="18" height="10" viewBox="0 0 18 10">
            <path d="M1 10a8 8 0 0 1 16 0z" fill="var(--foreground)" />
          </svg>
        )}
      </div>
      <ol className="relative flex justify-between">
        <li className="sr-only">Due on {shortDay(line.dueDate)}</li>
        <li className="w-0" aria-hidden="true">
          <Dot state="due" />
          <span className="absolute left-0 top-[25px] whitespace-nowrap text-small text-muted-foreground">Due</span>
        </li>
        {line.stops.map((s, i) => (
          <li key={s.step} className={cn('absolute flex flex-col', i === last - 1 ? 'right-0 items-end text-right' : '-translate-x-1/2 items-center text-center')} style={i === last - 1 ? undefined : { left: x(i + 1) }}>
            <Dot state={s.state} />
            <span className={cn('mt-2 whitespace-nowrap text-small', s.state === 'current' ? 'font-semibold' : 'text-muted-foreground')}>
              <span className="sr-only">
                {TONE_NAMES[s.tone]} message, {s.offset} days after the due date.{' '}
              </span>
              <span aria-hidden="true">
                {s.offset}
                {/* Only where there's room for it */}
                {!small && <span className="max-sm:hidden">{s.offset === 1 ? ' day' : ' days'}</span>}
              </span>
              {small && <span className="sr-only">{said(s, waits?.[s.step])}</span>}
            </span>
            {!small && (
              <>
                <span aria-hidden="true" className={cn('mt-1 text-body max-[359px]:text-[.875rem]', TONE_WEIGHT[s.tone], s.tone === 'final' && 'text-foreground')}>
                  {TONE_NAMES[s.tone]}
                </span>
                <span className="mt-0.5 hidden max-w-[11.5rem] text-small text-muted-foreground sm:block">{said(s, waits?.[s.step])}</span>
              </>
            )}
          </li>
        ))}
      </ol>
      <div className={small ? 'h-[38px]' : 'h-[72px] sm:h-[118px]'} />
    </div>
  )
}

function Dot({ state }: { state: Stop['state'] | 'due' }) {
  const full = state === 'sent' || state === 'due'
  return (
    <span aria-hidden="true" className={cn('relative block size-[17px] rounded-full border-[2.5px] bg-card', full ? 'border-foreground bg-foreground' : state === 'current' ? 'border-foreground' : state === 'skipped' ? 'border-foreground' : 'border-rest', state === 'due' && '-ml-px size-[9px] mt-1 border-0')}>
      {state === 'current' && <span className="absolute inset-[2.5px] rounded-full bg-foreground" />}
      {state === 'skipped' && <span className="absolute inset-x-[2.5px] top-1/2 h-[2px] -translate-y-1/2 bg-foreground" />}
    </span>
  )
}
