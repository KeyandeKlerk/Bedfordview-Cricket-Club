import type { Metadata } from 'next'
import { matchMetadata } from '@/lib/share/metadata'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return matchMetadata((await params).id, 'matches')
}

export default function MatchLayout({ children }: { children: React.ReactNode }) {
  return children
}
