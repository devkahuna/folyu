import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Call } from '@/components/ui/button'
import { openLink } from '../actions'

export const metadata: Metadata = { title: 'Open Folyu' }

/** Opening this page does nothing yet. Mail scanners open links too, so only the button signs you in. */
export default async function OpenPage({ searchParams }: { searchParams: Promise<{ t?: string; k?: string }> }) {
  const { t, k } = await searchParams
  if (!t) redirect('/sign-in')
  return (
    <div className="cast mr-2" style={{ '--len': 34 } as React.CSSProperties}>
      <form action={openLink} className="sheet sheet-open p-6 sm:p-8">
        <h1 className="text-title">You’re one press away</h1>
        <p className="mb-6 mt-2 text-muted-foreground">This keeps your link safe from the scanners that open every link in an email.</p>
        <input type="hidden" name="t" value={t} />
        <input type="hidden" name="k" value={k ?? ''} />
        <Call type="submit" autoFocus>
          Open Folyu
        </Call>
      </form>
    </div>
  )
}
