'use client'

/** For pages without the app's frame, like signing in. */
export default function FolyuError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto max-w-[460px] px-5 pt-[16vh]" role="alert">
      <h1 className="text-title">This page didn’t open</h1>
      <p className="mb-6 mt-3">That’s our fault. Try again, and if it keeps happening, come back in a few minutes.</p>
      <button type="button" className="btn btn-main" onClick={() => retry()}>
        Try again
      </button>
    </main>
  )
}
