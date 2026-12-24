import { env } from '@folyu/backend/env'

/** When these pages last changed. Change it whenever you change them, and tell customers about anything that matters. */
export const UPDATED = 'December 2026'

export const Us = () => {
  const e = env()
  return (
    <>
      Folyu is run by {e.COMPANY_LEGAL_NAME ?? 'the team behind this site'}
      {e.COMPANY_ADDRESS && `, ${e.COMPANY_ADDRESS}`}.{' '}
      {e.SUPPORT_EMAIL && (
        <>
          Write to us at <a href={`mailto:${e.SUPPORT_EMAIL}`}>{e.SUPPORT_EMAIL}</a>.
        </>
      )}
    </>
  )
}
