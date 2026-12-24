import type { Metadata, Viewport } from 'next'
import { headers } from 'next/headers'
import type { ReactNode } from 'react'
import './client.css'

/** Its own layout, so none of our fonts, colors or icons can end up on an agency's page. */
export const metadata: Metadata = { robots: { index: false, follow: false }, icons: { icon: 'data:,' } }
export const viewport: Viewport = { themeColor: '#f4f4f3' }

export default async function ClientLayout({ children }: { children: ReactNode }) {
  await headers() // Rendered per request, so the nonce in our security policy fits
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
