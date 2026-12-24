import { TONE_NAMES } from '@folyu/shared/types'
import type { Happened as Thing } from '@folyu/backend/use-cases/clients'

/** Everything that happened, newest first, each as a sentence. A message can be opened to read it as it went. */
export function Happened({ things, empty }: { things: Thing[]; empty: string }) {
  if (!things.length) return <p className="mt-3 text-muted-foreground">{empty}</p>
  return (
    <ol className="mt-4">
      {things.map((t) => (
        <li key={t.id} className="grid gap-x-6 border-t border-border py-3.5 first:border-t-0 sm:grid-cols-[72px_minmax(0,1fr)]">
          <span className="num text-small leading-6 text-muted-foreground">{t.on}</span>
          <div className="min-w-0">
            <p>
              {t.text}
              {t.isTest && !t.text.includes('as a test') && <span className="text-muted-foreground"> This was a test.</span>}
            </p>
            {t.note && <blockquote className="letter mt-2 max-w-[40rem] whitespace-pre-line border-l-2 border-border pl-4 text-[1.125rem]">{t.note}</blockquote>}
            {t.message && (
              <details className="mt-1">
                <summary className="link-quiet w-fit cursor-pointer list-none text-small text-muted-foreground [&::-webkit-details-marker]:hidden">Read the {TONE_NAMES[t.message.tone].toLowerCase()} message</summary>
                <div className="paper mt-2.5 max-w-[42rem] px-5 py-4">
                  <p className="text-small text-muted-foreground">To {t.message.to.join(', ')}</p>
                  <p className="mt-2 font-letter text-[1.125rem] font-semibold">{t.message.subject}</p>
                  <div className="letter mt-1 grid gap-3 text-[1.125rem]">
                    {t.message.text.map((paragraph, n) => (
                      <p key={n}>{paragraph}</p>
                    ))}
                  </div>
                </div>
              </details>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
