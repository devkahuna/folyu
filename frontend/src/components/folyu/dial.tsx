'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { TIER_NAMES, type Tier } from '@folyu/shared/types'

export const TIERS: Tier[] = ['vip', 'standard', 'auto']
/** Degrees from 12 o'clock. The same three stops as in the logo. */
export const STOPS = [-15, 30, 75] as const

const place = (angle: number, r: number) => ({ cx: Math.sin((angle * Math.PI) / 180) * r, cy: -Math.cos((angle * Math.PI) / 180) * r })

/** A picture of the Dial. The setting is always printed beside it, so it's hidden from screen readers. */
export function DialPicture({ tier, size, angle, onStop }: { tier: Tier; size: number; angle?: number; onStop?: (i: number) => void }) {
  const at = TIERS.indexOf(tier)
  return (
    <svg className="dial" width={size} height={size} viewBox="-50 -50 100 100" aria-hidden="true">
      <circle className="knob" r="36" />
      <path className="pointer" d="M0 -7V-25" style={{ transform: `rotate(${angle ?? STOPS[at]}deg)` }} />
      {STOPS.map((a, i) => (
        <circle key={a} className={cn('stop', i === at && 'on')} {...place(a, 45)} r="3.6" />
      ))}
      {onStop && STOPS.map((a, i) => <circle key={a} {...place(a, 45)} r="10" fill="transparent" onPointerDown={(e) => e.stopPropagation()} onClick={() => onStop(i)} style={{ cursor: 'pointer' }} />)}
    </svg>
  )
}

/**
 * The Dial you can turn: drag it, press a stop, tap the knob to move one on, or use the arrow keys.
 * Underneath it is a group of three radio buttons, which is what a keyboard and a screen reader use.
 */
export function Dial({ value, onTurn, size, label, disabled, className }: { value: Tier; onTurn: (tier: Tier) => void; size: number; label: string; disabled?: boolean; className?: string }) {
  const name = useId()
  const [angle, setAngle] = useState<number | null>(null)
  const drag = useRef<{ start: number; from: number; moved: number; x: number; y: number; at: number } | null>(null)
  const grab = useRef<HTMLDivElement>(null)
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const now = TIERS.indexOf(value)
  const [shown, setShown] = useState(now)
  useEffect(() => setShown(now), [now])

  const pointerAngle = (e: React.PointerEvent) => {
    const box = grab.current!.getBoundingClientRect()
    return (Math.atan2(e.clientX - box.left - box.width / 2, box.top + box.height / 2 - e.clientY) * 180) / Math.PI
  }
  const choose = (i: number) => {
    setAngle(null)
    setShown(i)
    if (i !== now) onTurn(TIERS[i]!)
  }
  const release = () => {
    const d = drag.current
    if (!d) return
    drag.current = null
    grab.current?.classList.remove('held')
    choose(d.moved < 4 ? (now + 1) % 3 : d.at)
    inputs.current[d.moved < 4 ? (now + 1) % 3 : d.at]?.focus({ preventScroll: true })
  }

  return (
    <fieldset className={cn('dial-box min-w-0 shrink-0', className)} disabled={disabled}>
      <legend className="sr-only">{label}</legend>
      <div
        ref={grab}
        className="dial-turn"
        style={{ width: size, height: size }}
        onPointerDown={(e) => {
          if (e.button || disabled) return
          drag.current = { start: pointerAngle(e), from: STOPS[shown]!, moved: 0, x: e.clientX, y: e.clientY, at: shown }
          e.currentTarget.setPointerCapture(e.pointerId)
          e.currentTarget.classList.add('held')
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.x, e.clientY - d.y))
          if (d.moved < 4) return
          const turned = ((((d.from + pointerAngle(e) - d.start + 180) % 360) + 360) % 360) - 180
          const held = Math.max(STOPS[0] - 4, Math.min(STOPS[2] + 4, turned))
          d.at = STOPS.reduce((best, stop, i) => (Math.abs(stop - held) < Math.abs(STOPS[best]! - held) ? i : best), 0)
          // It pulls towards the nearest stop, so you feel where it will land
          const off = held - STOPS[d.at]!
          setShown(d.at)
          setAngle(STOPS[d.at]! + off * Math.min(1, 0.35 + Math.abs(off) / 16))
        }}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <DialPicture tier={TIERS[shown]!} size={size} {...(angle === null ? {} : { angle })} onStop={disabled ? undefined : choose} />
      </div>
      {TIERS.map((tier, i) => (
        <input
          key={tier}
          ref={(el) => {
            inputs.current[i] = el
          }}
          className="sr-only"
          type="radio"
          name={name}
          value={tier}
          aria-label={TIER_NAMES[tier]}
          checked={shown === i}
          onChange={() => choose(i)}
        />
      ))}
    </fieldset>
  )
}
