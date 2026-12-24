// What may go out without the owner. Mirrors PRD section 9, for the four messages after the due date.
export const SETTINGS = [
  { id: 'vip', name: 'VIP', line: 'Every message waits for you. Best for your biggest clients.' },
  { id: 'standard', name: 'Standard', line: 'First nudges go out on their own once you’ve approved three for that client. Everything else waits for you.' },
  { id: 'auto', name: 'Auto', line: 'First nudges and follow-ups go out on their own. Firm, final and large ones still wait for you.' },
];
export const MESSAGES = [
  { id: 'nudge', name: 'First nudge', day: 3, wght: 380, from: 1, text: 'Hi Dana, a quick nudge on invoice #1042 for the Phase 2 identity work. Is anything blocked on your end that I can clear?' },
  { id: 'follow', name: 'Follow-up', day: 10, wght: 500, from: 2, text: 'Hi Dana, invoice #1042 for $6,800 was due on December 30 and is still open. Which day should I expect it?' },
  { id: 'firm', name: 'Firm', day: 21, wght: 680, from: 9, text: 'Hi Dana, invoice #1042 is now three weeks late. Please pay the $6,800 by Friday, January 29, or call me so we can fix what’s holding it up.' },
  { id: 'final', name: 'Final', day: 35, wght: 850, from: 9, text: 'Dana, this is my last reminder about invoice #1042. If the $6,800 isn’t paid by Friday, February 12, I’ll pause our work until it is.' },
];
export const goesOut = (message, setting) => setting >= message.from;
export const status = (message, setting) => (!goesOut(message, setting) ? 'Waits for you' : message.id === 'nudge' && setting === 1 ? 'Goes out after three approvals' : 'Goes out on its own');
