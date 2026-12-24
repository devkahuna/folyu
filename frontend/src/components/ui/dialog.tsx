'use client'

import { useEffect, useId, useRef, type ReactNode } from 'react'

/** Confirms something that can't be undone. The browser keeps focus inside, Escape closes, and focus goes back afterwards. */
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="m-auto w-[min(520px,calc(100vw-40px))] overflow-visible bg-transparent p-0 text-foreground backdrop:bg-foreground/35"
    >
      {open && (
        <div className="cast" style={{ '--len': 28 } as React.CSSProperties}>
          <div className="sheet sheet-open p-6 sm:p-7">
            <h2 id={id} className="text-subtitle">
              {title}
            </h2>
            <div className="mt-3">{children}</div>
          </div>
        </div>
      )}
    </dialog>
  )
}
