'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

/** Reads the page again every few seconds while it's in view, and when you come back to it. */
export function KeepFresh({ seconds }: { seconds: number }) {
  const router = useRouter()
  useEffect(() => {
    let last = Date.now()
    const again = () => {
      // Not while a dialog is open or something is being written
      if (document.visibilityState !== 'visible' || document.querySelector('dialog[open]')) return
      if (document.activeElement?.matches('textarea, input:not([type=radio]), select')) return
      last = Date.now()
      router.refresh()
    }
    const timer = setInterval(again, seconds * 1000)
    const back = () => {
      if (Date.now() - last > 5000) again()
    }
    document.addEventListener('visibilitychange', back)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', back)
    }
  }, [router, seconds])
  return null
}

/** The bars around a page stay as they were while you move between pages, so a notice there could be out of date. After half a minute they're read again. */
export function FreshFrame() {
  const router = useRouter()
  const path = usePathname()
  const last = useRef(0)
  useEffect(() => {
    const old = last.current > 0 && Date.now() - last.current > 30_000
    if (old) router.refresh()
    if (old || !last.current) last.current = Date.now()
  }, [path, router])
  return null
}
