import { describe, expect, it } from 'vitest'
import { isAutomatic } from '../../backend/src/domain/auto-reply'
import { contrast, pageColors } from '@folyu/shared/color'
import { firstName, personIn } from '../../backend/src/domain/contact'
import { clockTime } from '@folyu/shared/dates'
import { cleanDescription, invoiceLabel, projectOf } from '../../backend/src/domain/project'
import { paidLine } from '../../backend/src/domain/story'
import { scrub } from '../../backend/src/lib/log'

describe('who we greet', () => {
  it('uses the person Stripe names', () => {
    expect(personIn({ name: 'Acme Inc', individualName: 'Dana Reyes', email: 'ap@acme.com' })).toBe('Dana Reyes')
    expect(firstName('Dr. Dana Reyes')).toBe('Dana')
  })
  it('takes a name for a person only when the address agrees', () => {
    expect(personIn({ name: 'Dana Reyes', individualName: null, email: 'dana@acme.com' })).toBe('Dana Reyes')
    expect(personIn({ name: 'Dana Reyes', individualName: null, email: 'd.reyes@acme.com' })).toBe('Dana Reyes')
    expect(personIn({ name: 'Dana Reyes', individualName: null, email: 'accounts@acme.com' })).toBeNull()
    expect(personIn({ name: 'Acme Studio', individualName: null, email: 'acme@acme.com' })).toBeNull()
    expect(personIn({ name: 'Bright & Co', individualName: null, email: 'bright@brightco.com' })).toBeNull()
  })
})

describe('what an invoice is for', () => {
  it('says it the way a person would', () => {
    expect(cleanDescription('1 × Website retainer (at $2,140.00 / month)')).toBe('Website retainer')
    expect(projectOf([{ description: 'Hosting', amountCents: 2_000 }, { description: 'Phase 2 identity', amountCents: 680_000 }])).toBe('Phase 2 identity')
    expect(projectOf([{ description: null, amountCents: 1 }])).toBeNull()
    expect(invoiceLabel('1042')).toBe('#1042')
    expect(invoiceLabel('FW-1042')).toBe('FW-1042')
  })
})

describe('what came in', () => {
  const paid = { client: 'Acme', amount: '$6,800' }
  it('says after, never because of', () => {
    expect(paidLine({ ...paid, messagesBefore: 2, daysAfter: 2 })).toBe('Acme paid $6,800, two days after your second message.')
    expect(paidLine({ ...paid, messagesBefore: 1, daysAfter: 1 })).toBe('Acme paid $6,800, one day after your first message.')
    expect(paidLine({ ...paid, messagesBefore: 1, daysAfter: 0 })).toBe('Acme paid $6,800, the same day as your first message.')
    expect(paidLine({ ...paid, messagesBefore: 0, daysAfter: null })).toBe('Acme paid $6,800, before any message.')
  })
})

describe('an agency’s color', () => {
  it('always leaves words that can be read', () => {
    for (const color of ['#1F4E8C', '#FFE600', '#FFFFFF', '#000000', '#C1BEB1', '#FF6A00', '#2C6617', null, 'red', '#12']) {
      const c = pageColors(color)
      expect(contrast(c.fill, c.text), `text on ${color}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(c.link, '#FFFFFF'), `links in ${color}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(c.edge, '#FFFFFF'), `the edge of ${color}`).toBeGreaterThanOrEqual(3)
    }
  })
})

describe('automatic answers', () => {
  const mail = (change: Partial<Parameters<typeof isAutomatic>[0]>) => isAutomatic({ headers: {}, subject: 'Re: Invoice #1042', from: 'Dana <dana@acme.com>', ...change })
  it('knows them by their headers, sender or subject', () => {
    expect(mail({ headers: { 'auto-submitted': 'auto-replied' } })).toBe(true)
    expect(mail({ headers: { 'x-auto-response-suppress': 'All' } })).toBe(true)
    expect(mail({ headers: { precedence: 'bulk' } })).toBe(true)
    expect(mail({ from: 'MAILER-DAEMON@acme.com' })).toBe(true)
    expect(mail({ subject: 'Automatic reply: Invoice #1042' })).toBe(true)
    expect(mail({ subject: 'Out of office until January 4' })).toBe(true)
  })
  it('leaves people alone', () => {
    expect(mail({})).toBe(false)
    expect(mail({ headers: { 'auto-submitted': 'no' } })).toBe(false)
    expect(mail({ subject: 'Re: Invoice for the office signs' })).toBe(false)
  })
})

describe('time of day', () => {
  it('drops AM only in the hours people work', () => {
    const at = (time: string) => clockTime(new Date(`2026-12-23T${time}:00-05:00`), 'America/New_York')
    expect([at('09:00'), at('11:30'), at('16:30'), at('04:50'), at('00:05')]).toEqual(['9:00', '11:30', '4:30 PM', '4:50 AM', '12:05 AM'])
  })
})

describe('the log', () => {
  it('never keeps a key, a token, an address or a client’s link', () => {
    const secrets = ['rk_live_51AbCdEf', 'sk_test_abc123', 'whsec_abc123', 're_AbC_123', 'sb_secret_abc-123', 'dana@acme.com', 'eyJhbGciOi.eyJzdWIi.c2lnbmF0dXJl', 'postgres://user:pass@host/db', 'dj9yj2n9sbhtey3yz3vdssLoVfTddjz-3uY1q_jz', 'd2ef0f9c11da0041df17d06']
    const line = scrub(`key ${secrets.slice(0, 8).join(' ')} /p/${secrets[8]} /sign-in/open?t=${secrets[9]}&k=magiclink Bearer abc.def`)
    for (const secret of secrets) expect(line).not.toContain(secret)
    expect(line).not.toContain('abc.def')
  })
})
