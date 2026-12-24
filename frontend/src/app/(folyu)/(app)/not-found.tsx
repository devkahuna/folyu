import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="max-w-[36rem]">
      <h1 className="text-title">We can’t find that</h1>
      <p className="mb-6 mt-3 text-muted-foreground">It may have been deleted in Stripe, or the link isn’t complete.</p>
      <Link className="btn btn-main" href="/inbox">
        Go to your inbox
      </Link>
    </div>
  )
}
