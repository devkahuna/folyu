import type { Metadata } from 'next'
import { headers } from 'next/headers'
import './(client)/client.css'

export const metadata: Metadata = { title: 'Nothing here', robots: { index: false }, icons: { icon: 'data:,' } }

/** For addresses that don't exist. A client with half a link can land here, so it says nothing about us. */
export default async function GlobalNotFound() {
  await headers() // Rendered per request, so the nonce in our security policy fits
  return (
    <html lang="en">
      <body>
        <main>
          <div className="page">
            <h1>There’s nothing at this address</h1>
            <p style={{ marginTop: 8 }}>
              Part of the link may be missing. Copy the whole link and try again, or{' '}
              <a className="link" href="/">
                go to the front page
              </a>
              .
            </p>
          </div>
        </main>
      </body>
    </html>
  )
}
