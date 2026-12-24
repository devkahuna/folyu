'use client'

import Link from 'next/link'
import { useState } from 'react'
import { DialPicture } from '@/components/folyu/dial'
import { TIER_NAMES } from '@folyu/shared/types'
import type { ClientRow } from '@folyu/backend/use-cases/clients'

export function ClientList({ rows }: { rows: ClientRow[] }) {
  const [find, setFind] = useState('')
  const wanted = find.trim().toLowerCase()
  const hits = wanted ? rows.filter((r) => `${r.name} ${r.contact ?? ''}`.toLowerCase().includes(wanted)) : rows
  const [open, quiet] = [hits.filter((r) => r.openCount), hits.filter((r) => !r.openCount)]
  return (
    <>
      {rows.length > 8 && <input type="search" className="input mt-6 max-w-[22rem]" placeholder="Find a client" aria-label="Find a client" value={find} onChange={(e) => setFind(e.target.value)} />}
      <Rows rows={open} />
      {quiet.length > 0 && (
        <details className="mt-9" open={Boolean(wanted) || open.length === 0}>
          <summary className="w-fit cursor-pointer font-semibold">
            {quiet.length} {quiet.length === 1 ? 'client' : 'clients'} with nothing open
          </summary>
          <Rows rows={quiet} />
        </details>
      )}
      {!hits.length && <p className="mt-8">No client’s name has “{find.trim()}” in it.</p>}
    </>
  )
}

const Rows = ({ rows }: { rows: ClientRow[] }) =>
  rows.length > 0 && (
    <ul className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-2.5">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`/clients/${r.id}`} className="sheet on-sheet grid min-h-[72px] grid-cols-[38px_minmax(0,1fr)_auto] items-center gap-x-3.5 px-3.5 py-3 sm:gap-x-4 sm:px-4 transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--rest)]">
            <DialPicture tier={r.tier} size={38} />
            <span className="min-w-0">
              <span className="block text-[1.125rem] leading-snug tracking-[-.012em] sm:truncate">
                <b className="font-semibold">{r.name}</b> <span className="text-small tracking-normal text-muted-foreground max-sm:block">{TIER_NAMES[r.tier]}</span>
              </span>
              <span className="block text-small text-muted-foreground max-sm:hidden">{[r.muted ? 'Muted' : r.stopped ? 'Messages stopped' : null, r.usually, r.contact ? `Contact: ${r.contact}` : null].filter(Boolean).join('. ') || 'No payment history yet'}</span>
            </span>
            {r.openCount > 0 && (
              <span className="text-right">
                <span className="num block text-[1.125rem] font-[540]">{r.open}</span>
                <span className="block text-small text-muted-foreground">
                  {r.late ? (
                    <>
                      <span className="max-sm:hidden">oldest is </span>
                      {r.late}
                    </>
                  ) : (
                    `${r.openCount} open`
                  )}
                </span>
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  )
