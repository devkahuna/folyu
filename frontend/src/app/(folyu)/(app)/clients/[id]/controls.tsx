'use client'

import { useId, useState, useTransition } from 'react'
import { Dial } from '@/components/folyu/dial'
import { Say } from '@/components/ui/say'
import { TIER_LINES, TIER_NAMES, type Tier } from '@folyu/shared/types'
import { flipSwitch, notNow, turnTheDial } from '@/app/(folyu)/(app)/actions'

export function ClientDial({ id, name, tier, approvals, bySize, suggestion }: { id: string; name: string; tier: Tier; approvals: number; bySize: boolean; suggestion: string | null }) {
  const [said, setSaid] = useState('')
  const [, start] = useTransition()
  const turn = (to: Tier, suggested = false) =>
    start(async () => {
      const result = await turnTheDial({ customerId: id, tier: to, suggested })
      setSaid(result.ok ? result.text : result.problem)
    })
  return (
    <section className="cast mr-2" style={{ '--len': 26 } as React.CSSProperties} aria-label="The Dial">
      <Say>{said}</Say>
      <div className="sheet sheet-open on-sheet flex flex-wrap items-center gap-x-9 gap-y-5 p-6 sm:p-8">
        <Dial value={tier} onTurn={(to) => turn(to)} size={132} label={`${name}’s setting`} />
        <div className="min-w-0 flex-1 basis-[15rem]">
          <p className="text-[1.75rem] font-[560] leading-tight tracking-[-.025em]">{TIER_NAMES[tier]}</p>
          <p className="mt-1.5">{TIER_LINES[tier]}</p>
          {tier === 'standard' && approvals < 3 && <p className="mt-2 text-small text-muted-foreground">You’ve approved {approvals} of 3 so far.</p>}
          {tier === 'vip' && bySize && <p className="mt-2 text-small text-muted-foreground">We put your three biggest clients on VIP when you connected Stripe. Turn it if that’s too careful.</p>}
          <p className="mt-3 text-small text-muted-foreground">Drag the pointer, press a stop, or use the arrow keys.</p>
        </div>
        {suggestion && (
          <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-1 rounded-field bg-accent px-4 py-3">
            <p className="min-w-0 flex-1 basis-[16rem]">{suggestion}</p>
            <button type="button" className="link tap" onClick={() => turn('auto', true)}>
              Move to Auto
            </button>
            <button type="button" className="link tap" onClick={() => start(() => notNow({ customerId: id }))}>
              Not now
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

export function Switches({ id, name, muted, courtesyOn, courtesyDays }: { id: string; name: string; muted: boolean; courtesyOn: boolean; courtesyDays: number }) {
  return (
    <section className="sheet divide-y divide-border px-5 sm:px-6">
      <Switch on={courtesyOn} title={`A note ${courtesyDays} ${courtesyDays === 1 ? 'day' : 'days'} before the due date`} text="A friendly heads-up while there’s still time. It follows the Dial like any other nudge." flip={(on) => flipSwitch({ customerId: id, name: 'courtesyOn', on })} />
      <Switch on={muted} title={`Mute ${name}`} text="No messages at all, about any invoice, until you switch this off." flip={(on) => flipSwitch({ customerId: id, name: 'muted', on })} />
    </section>
  )
}

function Switch({ on, title, text, flip }: { on: boolean; title: string; text: string; flip: (on: boolean) => Promise<void> }) {
  const id = useId()
  const [, start] = useTransition()
  const [now, setNow] = useState(on)
  return (
    <div className="flex items-start gap-5 py-5">
      <div className="min-w-0 flex-1">
        <p id={id} className="font-semibold">
          {title}
        </p>
        <p id={`${id}-text`} className="text-small text-muted-foreground">
          {text}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        <span className="text-small text-muted-foreground" aria-hidden="true">
          {now ? 'On' : 'Off'}
        </span>
        <button
          type="button"
          role="switch"
          className="switch"
          aria-checked={now}
          aria-labelledby={id}
          aria-describedby={`${id}-text`}
          onClick={() => {
            const to = !now
            setNow(to)
            start(async () => {
              try {
                await flip(to)
              } catch {
                setNow(!to)
              }
            })
          }}
        />
      </div>
    </div>
  )
}
