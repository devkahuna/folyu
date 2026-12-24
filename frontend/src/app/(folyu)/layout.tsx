import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import { headers } from 'next/headers'
import type { ReactNode } from 'react'
import { LocalStrip } from '@/components/folyu/local-strip'
import { now } from '@folyu/backend/clock'
import { appUrl, env, isLocalStack } from '@folyu/backend/env'
import '../globals.css'

const hanken = localFont({ src: '../../fonts/hanken-grotesk.woff2', variable: '--font-hanken', weight: '100 900', display: 'swap' })
const newsreader = localFont({ src: '../../fonts/newsreader.woff2', variable: '--font-newsreader', weight: '200 800', display: 'swap' })

export function generateMetadata(): Metadata {
  return { metadataBase: new URL(appUrl()), title: { default: 'Folyu', template: '%s · Folyu' }, description: 'Invoice follow-ups you approve.' }
}
export const viewport: Viewport = { themeColor: '#F3F0E7' }

export default async function FolyuLayout({ children }: { children: ReactNode }) {
  await headers() // Rendered per request, so the nonce in our security policy fits
  return (
    <html lang="en" className={`${hanken.variable} ${newsreader.variable}`}>
      <body>
        {children}
        {isLocalStack() && <LocalStrip at={now().toISOString()} world={env().LOCAL_WORLD_URL ?? '/'} />}
      </body>
    </html>
  )
}
