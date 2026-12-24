'use client'

import { useState, useTransition } from 'react'
import { noteOnSkip } from '../actions'

/** A message you've dealt with, folded to one line, with Undo until it leaves. */
export function Folded({ id, name, amount, text, canUndo, skipped, onUndo }: { id: string; name: string; amount: string; text: string; canUndo: boolean; skipped: boolean; onUndo: () => void }) {
  const [noting, setNoting] = useState(false)
  const [note, setNote] = useState('')
  const [saved, setSaved] = useState('')
  const [busy, start] = useTransition()
  return (
    <div className="unfold rounded-sheet px-5 py-3.5 shadow-[inset_0_0_0_1px_var(--border)]">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <p className="min-w-0 flex-1 basis-[14rem]">
          <span className="font-semibold">{name}</span> <span className="num text-muted-foreground">{amount}</span>
          <span className="block">{text}</span>
          {saved && <span className="block text-small text-muted-foreground">“{saved}”</span>}
        </p>
        {skipped && !noting && !saved && (
          <button type="button" className="link tap" onClick={() => setNoting(true)}>
            Add a note
          </button>
        )}
        {canUndo && (
          <button type="button" className="link tap" onClick={onUndo} aria-label={`Undo, ${name}`}>
            Undo
          </button>
        )}
      </div>
      {noting && (
        <form
          className="mt-3 flex flex-wrap gap-2.5"
          onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
              if ((await noteOnSkip({ touchId: id, note })).ok) setSaved(note.trim())
              setNoting(false)
            })
          }}
        >
          <input className="input flex-1 basis-[14rem]" aria-label={`Note about ${name}`} placeholder="How did you handle it?" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} autoFocus />
          <button type="submit" className="btn btn-main" disabled={busy || !note.trim()}>
            {busy ? 'Saving…' : 'Save note'}
          </button>
        </form>
      )}
    </div>
  )
}
