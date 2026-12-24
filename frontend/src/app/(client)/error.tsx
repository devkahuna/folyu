'use client'

export default function ClientError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main>
      <div className="page">
        <h1>This page didn’t open</h1>
        <p style={{ margin: '8px 0 20px' }}>That’s our fault, not yours. Try again, or reply to the email the link came in.</p>
        <button className="button" type="button" onClick={() => retry()}>
          Try again
        </button>
      </div>
    </main>
  )
}
