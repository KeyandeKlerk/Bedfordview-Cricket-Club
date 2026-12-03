import type { Metadata } from 'next'

// The guest access token lives in the query string: keep it out of Referer headers and search indexes.
export const metadata: Metadata = {
  title: 'Your order',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

export default function OrderLayout({ children }: { children: React.ReactNode }) {
  return children
}
