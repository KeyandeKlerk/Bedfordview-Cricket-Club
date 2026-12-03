import StatsContent from '@/components/StatsContent'

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const { category } = await searchParams
  return <StatsContent initialCategory={category === 'junior' ? 'junior' : 'senior'} />
}
