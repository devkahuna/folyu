'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useTransition } from 'react'
import { cn } from '@/lib/cn'
import { Cast } from '@/components/folyu/cast'
import { ContactForm } from '../_parts/contact-form'
import { DayLine } from '@/components/folyu/day-line'
import { Dial, DialPicture } from '@/components/folyu/dial'
import { TonePill, TONE_WEIGHT } from '@/components/folyu/tone'
import { Button } from '@/components/ui/button'
import { Say } from '@/components/ui/say'
import { TIER_LINES, TIER_NAMES, TONES, TONE_NAMES, type Tier, type Tone } from '@folyu/shared/types'
import type { Card } from '@folyu/backend/use-cases/inbox'
import { changeTone, turnTheDial } from '../actions'

export type Pressed = 'approve' | 'snooze' | 'skip'
type Props = {
  card: Card
  open: boolean
  /** How many messages this client has, printed on the first of them. */
  more: number
  onToggle: () => void
  onPress: (what: Pressed, choice?: string) => void
  onTurn: () => void
  snoozing: boolean
  working: Pressed | null
  problem: string
}

/** One invoice that needs a message. Closed it's a row. Open it stands up, and its shadow says how late it is. */
export function MessageCard({ card, open, more, onToggle, ...rest }: Props) {
  const { invoice: i, client: c } = card
  const head = (
    <button id={`row-${card.id}`} type="button" onClick={onToggle} aria-expanded={open} className="grid min-h-[72px] w-full grid-cols-[38px_minmax(0,1fr)_auto] items-center -outline-offset-4 gap-x-3.5 rounded-sheet px-3.5 py-3 text-left sm:grid-cols-[38px_minmax(0,1fr)_auto_minmax(104px,auto)] sm:gap-x-4 sm:px-4">
      <DialPicture tier={c.tier} size={38} />
      <span className="min-w-0">
        <span className="block text-[1.125rem] leading-snug tracking-[-.012em] sm:truncate">
          <b className="font-semibold">{c.name}</b> <span className="text-small tracking-normal text-muted-foreground">{TIER_NAMES[c.tier]}</span>
        </span>
        <span className="block text-small text-muted-foreground">
          {i.label}
          {i.project && <span className="max-sm:hidden">, {i.project}</span>}. <span className="font-medium text-foreground">{i.late}</span>
          {more > 0 && <span>. First of {more}</span>}
        </span>
      </span>
      <TonePill tone={card.tone} className="max-sm:col-start-2 max-sm:row-start-2 max-sm:mt-1.5 max-sm:justify-self-start" />
      <span className="num text-right text-[1.125rem] font-[540] max-sm:col-start-3 max-sm:row-start-1">{i.amount}</span>
    </button>
  )
  if (!open) return <div className="sheet on-sheet transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--rest)]">{head}</div>
  return (
    <Cast days={i.daysLate}>
      <article className="sheet sheet-open on-sheet" aria-label={`${c.name}, ${i.label}`}>
        {head}
        <Inside card={card} {...rest} />
      </article>
    </Cast>
  )
}

function Inside({ card, onPress, onTurn, snoozing, working, problem }: Omit<Props, 'open' | 'more' | 'onToggle'>) {
  const { client: c, invoice: i } = card
  const [turned, setTurned] = useState('')
  const [writing, setWriting] = useState<Tone | null>(null)
  const [wrong, setWrong] = useState('')
  const [contact, setContact] = useState(false)
  const [, start] = useTransition()
  const say = working === 'approve' ? 'Approving…' : 'Approve'

  const turn = (tier: Tier) => {
    onTurn()
    start(async () => {
      const result = await turnTheDial({ customerId: c.id, tier })
      setTurned(result.ok ? result.text : result.problem)
    })
  }
  const tone = (to: Tone) => {
    setWriting(to)
    setWrong('')
    start(async () => {
      const result = await changeTone({ touchId: card.id, tone: to })
      setWriting(null)
      if (!result.ok) setWrong(result.problem)
    })
  }

  return (
    <div className="unfold grid gap-x-8 gap-y-6 px-3.5 pb-5 pt-2 sm:px-5 sm:pb-6 md:grid-cols-[132px_minmax(0,1fr)]">
      <Say>{turned}</Say>
      <div className="flex items-center gap-5 md:block">
        <Dial value={c.tier} onTurn={turn} size={84} label={`${c.name}’s setting`} />
        <p className="min-w-0 md:mt-2.5">
          <b className="font-semibold">{TIER_NAMES[c.tier]}</b>
          <span className="block text-small text-muted-foreground">{TIER_LINES[c.tier]}</span>
        </p>
      </div>

      <div className="min-w-0">
        <p className="text-muted-foreground">
          <Link className="link-quiet text-foreground" href={`/invoices/${i.id}`}>
            Invoice {i.label}
          </Link>
          {i.project && `, ${i.project}`}. Due {i.due}.{i.partPaid && ` ${i.partPaid} of ${i.total} has come in.`} {card.usually && `${card.usually}. `}
          {card.lastMessage && `Last: ${card.lastMessage}.`}
        </p>
        {card.line && (
          <div className="mt-2 max-w-[34rem] pr-3">
            <DayLine line={card.line} small />
          </div>
        )}

        {card.changed && <p className="mt-4 rounded-field bg-background px-4 py-3 font-medium">{card.changed}</p>}

        <div className={cn('mt-5 transition-opacity', writing && 'opacity-40')} aria-busy={writing !== null}>
          <p className="text-small text-muted-foreground">
            To {c.email ? `${c.contact ? `${c.contact}, ` : ''}${[c.email, ...c.cc].join(', ')}` : 'nobody yet. Add an address to send this.'}{' '}
            <button type="button" className="link tap ml-1" onClick={() => setContact(!contact)} aria-expanded={contact}>
              {contact ? 'Close' : c.email ? 'Change' : 'Add an address'}
            </button>
          </p>
          {contact && (
            <div className="my-4 rounded-field bg-background p-4">
              <ContactForm client={c} onDone={() => setContact(false)} />
            </div>
          )}
          <p className="mt-3 font-letter text-[1.1875rem] font-semibold leading-snug">{card.subject}</p>
          <div className="letter mt-1.5 grid max-w-[42rem] gap-2">
            {card.text.map((p, n) => (
              <p key={n} className="whitespace-pre-line">
                {p}
              </p>
            ))}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Button kind="main" keys="A" className="max-sm:col-span-3 max-sm:min-h-[52px]" onClick={() => (c.email ? onPress('approve') : setContact(true))} disabled={working !== null || writing !== null}>
            {say}
          </Button>
          <Link id={`edit-${card.id}`} className="btn" href={`/messages/${card.id}`}>
            Edit<kbd aria-hidden="true">E</kbd>
          </Link>
          <Button keys="S" onClick={() => onPress('snooze')} disabled={working !== null} aria-expanded={snoozing}>
            {working === 'snooze' ? 'Snoozing…' : 'Snooze'}
          </Button>
          <Button keys="K" onClick={() => onPress('skip')} disabled={working !== null} title="I handled it">
            {working === 'skip' ? 'Skipping…' : 'Skip'}
          </Button>
          {card.step > 0 && (
            <div className="tones max-sm:col-span-3 max-sm:justify-between sm:ml-auto" role="group" aria-label="Tone">
              {TONES.map((t) => (
                <button key={t} type="button" aria-pressed={(writing ?? card.tone) === t} disabled={writing !== null || working !== null} className={cn(TONE_WEIGHT[t], t === 'final' && 'is-final')} onClick={() => t !== card.tone && tone(t)}>
                  {TONE_NAMES[t]}
                </button>
              ))}
            </div>
          )}
        </div>
        {snoozing && <Snooze onPick={(choice) => onPress('snooze', choice)} />}
        <p className="mt-3.5 text-small text-muted-foreground">{writing ? 'Writing it again…' : card.why}</p>
        {(problem || wrong) && <p className="problem">{problem || wrong}</p>}
      </div>
    </div>
  )
}

function Snooze({ onPick }: { onPick: (choice: string) => void }) {
  const [date, setDate] = useState('')
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => first.current?.focus(), [])
  return (
    <div className="unfold mt-3 flex flex-wrap items-center gap-2 rounded-field bg-background p-3" role="group" aria-label="Snooze until">
      <button ref={first} type="button" className="btn" onClick={() => onPick('week')}>
        For a week
      </button>
      <Button onClick={() => onPick('monday')}>Until Monday</Button>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (date) onPick(date)
        }}
      >
        <input type="date" className="input w-auto" aria-label="Snooze until this day" value={date} onChange={(e) => setDate(e.target.value)} />
        <button type="submit" className="btn" disabled={!date}>
          Until this day
        </button>
      </form>
    </div>
  )
}
