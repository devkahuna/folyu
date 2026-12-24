import type { CSSProperties } from 'react'
import type { pageColors } from '@folyu/shared/color'

type Colors = ReturnType<typeof pageColors>
export const look = (c: Colors) => ({ '--fill': c.fill, '--text': c.text, '--edge': c.edge, '--link': c.link }) as CSSProperties

/** The company's first letter on its own color, so the browser tab isn't empty and isn't ours. */
export function tabIcon(company: string, c: Colors): string {
  const letter = (company.match(/[\p{L}\p{N}]/u)?.[0] ?? '').toUpperCase()
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${c.fill}"/><text x="16" y="23" font-family="system-ui,sans-serif" font-size="20" font-weight="700" text-anchor="middle" fill="${c.text}">${letter}</text></svg>`)}`
}

export const Brand = ({ company, logo }: { company: string; logo: string | null }) => (
  <div className="brand">
    {logo ? <img src={logo} alt={company} /> : company}
  </div>
)

/** Rendered as a page of its own and not with notFound(), because that one stays empty for people without scripts. */
export const BadLink = () => (
  <main>
    <div className="page">
      <h1>This link doesn’t work</h1>
      <p style={{ marginTop: 8 }}>Part of it may be missing. Try copying the whole link from the email, or just reply to that email.</p>
    </div>
  </main>
)

export const Busy = () => (
  <main>
    <div className="page">
      <h1>One moment</h1>
      <p className="about">This page was opened a lot in a short time. Try again in a few minutes.</p>
    </div>
  </main>
)
