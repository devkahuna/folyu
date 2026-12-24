'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { Call, CallLink } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { sendLink } from './actions'

/** `mailbox` is only there with `npm run stack`, where no email is really sent. */
export function SignInForm({ mailbox }: { mailbox: string | null }) {
  const [state, run, busy] = useActionState(sendLink, null)
  const [other, setOther] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const sentTo = state && 'sentTo' in state && !other ? state.sentTo : null
  useEffect(() => {
    if (sentTo) title.current?.focus()
  }, [sentTo])
  if (sentTo) {
    const address = <b className="font-semibold wrap-anywhere">{sentTo}</b>
    return (
      <div className="arrive">
        <h1 ref={title} tabIndex={-1} className="text-title">
          {mailbox ? 'Your link is ready' : 'Check your email'}
        </h1>
        {mailbox ? (
          <>
            <p className="mb-6 mt-3">This is a try-out copy, so nothing is really emailed. The link for {address} is waiting in the pretend mailbox.</p>
            <CallLink href={mailbox}>Open the pretend mailbox</CallLink>
          </>
        ) : (
          <p className="mt-3">We sent a link to {address}. It works once, for one hour. If it isn’t there in a minute, look in your spam folder.</p>
        )}
        <button type="button" className="link tap mt-6 block" onClick={() => setOther(true)}>
          Use another address
        </button>
      </div>
    )
  }
  return (
    <>
      <h1 className="text-title">Sign in, or start your 14 days</h1>
      <p className="mt-2 text-muted-foreground">We’ll email you a link. There’s no password and no card.</p>
      <form
        action={(form) => {
          setOther(false)
          run(form)
        }}
        className="mt-6 grid gap-5"
        noValidate
      >
        <Field tall label="Work email" name="email" type="email" autoComplete="email" inputMode="email" defaultValue={state && 'email' in state ? state.email : ''} problem={state && 'problem' in state ? state.problem : undefined} />
        <Call type="submit" className="justify-between" disabled={busy}>
          {busy ? 'Sending…' : 'Email me a link'}
        </Call>
      </form>
    </>
  )
}
