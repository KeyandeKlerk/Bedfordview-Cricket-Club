import StatsContent from '@/components/StatsContent'

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ category?: string; team?: string }> }) {
  const { category, team } = await searchParams
  return <StatsContent key={`${category}:${team}`} initialCategory={category === 'junior' ? 'junior' : 'senior'} initialTeam={typeof team === 'string' ? team : undefined} />
}
