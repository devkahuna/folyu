'use client'

import './(client)/client.css'

/** The last resort, when even a layout fails. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <main>
          <div className="page">
            <title>Something went wrong</title>
            <h1>This page didn’t open</h1>
            <p style={{ margin: '8px 0 20px' }}>That’s our fault. Try again, and if it keeps happening, come back in a few minutes.</p>
            <button className="button" type="button" onClick={() => retry()}>
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  )
}
