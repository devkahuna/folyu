import { ordinal, plural } from '@folyu/shared/dates'
import { LINK, type Draft, type DraftInput } from './draft'

/**
 * The written messages. They are used when there is no model, when it fails, and when it breaks a rule,
 * so many clients will read them. Each says what is owed, asks for one thing, and leaves the door open.
 */
export function writeTemplate(input: DraftInput): Draft {
  const { invoice, project, facts, dueDate, contact, client, kind, promised, paidSoFar, step, tone, history } = input
  const name = contact ?? `${client} team`
  const work = project ? ` for ${project}` : ''
  const late = plural(facts.daysLate, 'day')
  const paid = paidSoFar ? `Thanks for the ${paidSoFar} that’s already come in. ` : ''
  const close = (words: string) => `${words}\n${input.signoff}`
  const letter = (greeting: string, paragraphs: (string | false | null)[], signoff: string): Draft => ({
    subject: `Invoice ${invoice}${project ? `, ${project}` : ''}`,
    body: [`${greeting},`, ...paragraphs.filter(Boolean), LINK, signoff].join('\n\n'),
  })

  if (kind === 'after_promise' && promised) {
    const open = `${paid}You’d planned to pay invoice ${invoice}${work} by ${promised}, and I don’t see it yet. ${facts.amount} is still open.`
    if (tone === 'friendly' || tone === 'standard') {
      return letter(`Hi ${name}`, [open, 'Has it gone out already, or is there a new date I should note down?'], close('Thanks,'))
    }
    return letter(`Hi ${name}`, [open, `Please pay it by ${facts.payBy}. If something has changed on your side, tell me what it is and we’ll work out what happens next.`], close('Thanks,'))
  }

  if (step === 0) {
    return letter(
      `Hi ${name}`,
      [`${paid}A quick heads-up that invoice ${invoice}${work} is due on ${dueDate}. It’s for ${facts.amount}.`, 'Is there anything you need from me to get it through, like a PO number or a different billing contact?'],
      close('Thanks,'),
    )
  }

  switch (tone) {
    case 'friendly':
      return letter(
        `Hi ${name}`,
        [
          `${paid}A quick nudge on invoice ${invoice}${work}. ${facts.amount} was due on ${dueDate}.${input.usualPayDay ? ` You usually pay us around the ${ordinal(input.usualPayDay)}, so it may already be on its way.` : ''}`,
          'Is anything blocked on your end that I can clear?',
        ],
        close('Thanks,'),
      )
    case 'standard':
      return letter(
        `Hi ${name}`,
        [
          `${paid}Invoice ${invoice}${work} is still open. It was due on ${dueDate}, so ${facts.amount} is now ${late} late.`,
          'Could you tell me which day to expect it? If it’s waiting on a PO or an approval, let me know what you need and I’ll send it over.',
        ],
        close('Thanks,'),
      )
    case 'firm':
      return letter(
        `Hi ${name}`,
        [
          `${paid}${history.length ? `I’ve written ${history.length === 1 ? 'before' : `${history.length} times`} about invoice ${invoice}${work}, and` : `I’m writing about invoice ${invoice}${work}.`} ${facts.amount} is still unpaid. It was due on ${dueDate}, ${late} ago.`,
          `Please pay it by ${facts.payBy}. If something is holding it up, tell me what it is and I’ll help sort it out.`,
        ],
        close('Thank you,'),
      )
    case 'final':
      return letter(
        contact ?? `Hi ${client} team`,
        [
          `${paid}This is my last reminder about invoice ${invoice}${work}. ${facts.amount} has been due since ${dueDate}, which is ${late} now.`,
          `Please pay it by ${facts.payBy}.${input.canPauseWork ? ' If it isn’t paid by then, I’ll pause our work until it is.' : ''}`,
          'If there’s a reason it can’t be paid, please tell me so we can agree on what happens next.',
        ],
        input.signoff,
      )
  }
}
