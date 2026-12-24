'use client'

import { Button } from '@/components/ui/button'

/** What happened, what it means for their clients, what to do (docs/design.md §7). */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const code = error instanceof Error && 'digest' in error ? String(error.digest) : null
  return (
    <div className="max-w-[36rem]" role="alert">
      <h1 className="text-title">This page didn’t open</h1>
      <p className="mt-3">That’s our fault. It doesn’t change what goes to your clients: messages you approved still go out, and nothing else does.</p>
      <Button kind="main" className="mt-6" onClick={() => retry()}>
        Try again
      </Button>
      {code && <p className="mt-6 text-small text-muted-foreground">If it keeps happening, send us this code: {code}</p>}
    </div>
  )
}
