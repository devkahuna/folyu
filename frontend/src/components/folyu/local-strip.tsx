'use client'

import { useEffect, useState } from 'react'

/** Only with `npm run stack`: says that nothing here is real, what time it thinks it is where you are, and where the mailbox is. */
export function LocalStrip({ at, world }: { at: string; world: string }) {
  const [time, setTime] = useState('')
  useEffect(() => setTime(new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(at))), [at])
  return (
    <aside aria-label="About this copy" className="local-strip bg-foreground px-5 py-2 text-center text-small text-white">
      Try-out copy. Nothing here is real. {time && `It’s ${time}. `}
      <a className="font-semibold underline underline-offset-4" href={world}>
        Open the mailbox, Stripe and clock
      </a>
    </aside>
  )
}
