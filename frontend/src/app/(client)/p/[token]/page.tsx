import type { Metadata } from 'next'
import { after } from 'next/server'
import { cache } from 'react'
import { loadClientPage, noteOpened, type ClientPage } from '@folyu/backend/use-cases/client-page'
import { network } from '@/lib/network'
import { allow } from '@folyu/backend/use-cases/rate-limit'
import { BadLink, Brand, Busy, look, tabIcon } from '@/app/(client)/look'
import { answer } from './actions'
import { Answers } from './answers'

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ said?: string }> }
const load = cache(loadClientPage)

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const loaded = await load((await params).token)
  if (!loaded) return { title: 'Link not found' }
  const { company, invoice, colors } = loaded.page
  return { title: `Invoice ${invoice}, ${company}`, icons: { icon: { url: tabIcon(company, colors), type: 'image/svg+xml' } } }
}

/** Lets a client answer in one press: pay, pick a day, ask for paperwork, or say what's wrong. */
export default async function InvoicePage({ params, searchParams }: Props) {
  if (!(await allow('page', await network(), 200, 10))) return <Busy />
  const { token } = await params
  const loaded = await load(token)
  if (!loaded) return <BadLink />
  const { found, page: p } = loaded
  const { said } = await searchParams
  if (said === undefined) after(() => noteOpened(found))

  return (
    <div style={look(p.colors)}>
      {p.isTest && <p className="test">This is a test page, for you. It’s what your client will see. Answers here come to you, and nothing reaches your client.</p>}
      <main>
        <div className="page">
          <Brand company={p.company} logo={p.hasLogo ? `/p/${token}/logo` : null} />
          {p.state === 'open' ? <Open p={p} token={token} just={said === '1'} /> : <Closed p={p} />}
        </div>
      </main>
    </div>
  )
}

const About = ({ p }: { p: ClientPage }) => (
  <p className="about">
    Invoice {p.invoice}
    {p.project && `, ${p.project}`}
  </p>
)

function Closed({ p }: { p: ClientPage }) {
  const [title, text] =
    p.state === 'paid'
      ? ['Already paid, thank you.', 'There’s nothing left to do.']
      : p.state === 'processing'
        ? ['Your payment is on its way.', 'Bank payments can take a few working days to arrive. You don’t need to do anything.']
        : ['This invoice is closed.', `There’s nothing to pay here. If that surprises you, ask ${p.company}.`]
  return (
    <>
      <h1>{title}</h1>
      <p style={{ margin: '6px 0 22px' }}>{text}</p>
      <About p={p} />
      <p className="amount">{p.amount}</p>
    </>
  )
}

function Open({ p, token, just }: { p: ClientPage; token: string; just: boolean }) {
  const pay = (
    <a className="choice" href={`/p/${token}/pay`} rel="nofollow">
      Pay invoice
    </a>
  )
  const send = { promise: answer.bind(null, token, 'promise'), paperwork: answer.bind(null, token, 'paperwork'), problem: answer.bind(null, token, 'problem') }
  // The key changes with a new answer, which folds the forms away again
  const others = <Answers key={p.said?.at} send={send} again={p.said !== null} company={p.company} suggestions={p.suggestions} firstDay={p.firstDay} lastDay={p.lastDay} />
  return (
    <>
      <h1 className="about" style={{ fontSize: 'inherit', fontWeight: 400, letterSpacing: 0 }}>
        Invoice {p.invoice}
        {p.project && `, ${p.project}`}
      </h1>
      <p className="amount">{p.amount}</p>
      {p.due && <p className="about">Due {p.due}</p>}
      {p.paidSoFar && <p className="about">{p.paidSoFar} has come in already. This is what’s left.</p>}
      {p.said ? (
        <>
          <div className="answer" role={just ? 'status' : undefined}>
            <h2>{{ promise: 'Thank you, that’s noted', paperwork: 'Your request is in', problem: 'Your message is in' }[p.said.type]}</h2>
            <p>{p.said.text}</p>
          </div>
          <div className="choices">{pay}</div>
          {others}
        </>
      ) : (
        <div className="choices">
          {pay}
          {others}
        </div>
      )}
      <p className="foot">Questions? Reply to the email this link came in, and it reaches {p.company}.</p>
    </>
  )
}
