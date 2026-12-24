'use client'

import { useState, useTransition } from 'react'
import { switchMode } from '../actions'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'

/** Leaving Test Mode is the one moment where clients come into it, so we say exactly what changes. */
export function GoLive({ label = 'Go live', className }: { label?: string; className?: string }) {
  const [open, setOpen] = useState(false)
  const [problem, setProblem] = useState('')
  const [busy, start] = useTransition()
  const go = () =>
    start(async () => {
      const result = await switchMode({ live: true })
      if (result.ok) setOpen(false)
      else setProblem(result.problem)
    })
  return (
    <>
      <button type="button" className={className ?? 'link tap whitespace-nowrap'} onClick={() => setOpen(true)}>
        {label}
      </button>
      <Dialog
        open={open}
        title="Ready to write to your clients?"
        onClose={() => {
          setOpen(false)
          setProblem('')
        }}
      >
        <ul className="grid gap-2.5 text-body">
          <li>From now on, messages go to your clients instead of you.</li>
          <li>Nothing leaves this minute. Every message still waits for you, unless a client’s Dial lets a nudge go by itself.</li>
          <li>The first message about any invoice that’s already late waits for you, whatever its Dial says. It won’t be a firm one.</li>
          <li>What you tried out in Test Mode is cleared. Your edits, Dials and settings stay.</li>
        </ul>
        {problem && <p className="problem">{problem}</p>}
        <div className="mt-6 flex flex-wrap gap-2.5">
          <Button kind="main" onClick={go} disabled={busy}>
            {busy ? 'Switching…' : 'Go live'}
          </Button>
          <Button onClick={() => setOpen(false)}>Stay in Test Mode</Button>
        </div>
      </Dialog>
    </>
  )
}
