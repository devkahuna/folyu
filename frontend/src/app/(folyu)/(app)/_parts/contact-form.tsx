'use client'

import { useState, useTransition } from 'react'
import { changeContact } from '../actions'
import { Field } from '@/components/ui/field'
import { Button } from '@/components/ui/button'

/** Who gets the messages. What the owner types here stays, whatever Stripe says later. */
export function ContactForm({ client, onDone }: { client: { id: string; contact: string | null; contactName?: string | null; email: string | null; cc: string[] }; onDone?: () => void }) {
  const [busy, start] = useTransition()
  const [note, setNote] = useState<{ field?: string; text: string } | null>(null)
  const about = (field: string) => (note?.field === field ? note.text : undefined)
  return (
    <form
      className="@container grid gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        start(async () => {
          const result = await changeContact({ customerId: client.id, contactName: String(form.get('contactName')), email: String(form.get('email')), cc: String(form.get('cc')) })
          if (!result.ok) return setNote({ ...(result.field ? { field: result.field } : {}), text: result.problem })
          setNote({ text: 'Saved' })
          onDone?.()
        })
      }}
    >
      <div className="grid gap-4 @md:grid-cols-2">
        <Field label="Contact’s name" name="contactName" autoComplete="off" defaultValue={client.contactName ?? client.contact ?? ''} problem={about('contactName')} />
        <Field label="Email address" name="email" type="email" autoComplete="off" defaultValue={client.email ?? ''} problem={about('email')} />
      </div>
      <Field label="Copy in" name="cc" autoComplete="off" help="Up to five addresses, with commas between them." defaultValue={client.cc.join(', ')} problem={about('cc')} />
      <div className="flex items-center gap-4">
        <Button type="submit" kind="main" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </Button>
        <span role="status" className="text-muted-foreground">
          {note && !note.field ? note.text : ''}
        </span>
      </div>
    </form>
  )
}
