/** Changes are read out politely to people who can't see them happen. */
export const Say = ({ children }: { children: string }) => (
  <p className="sr-only" role="status" aria-live="polite">
    {children}
  </p>
)
