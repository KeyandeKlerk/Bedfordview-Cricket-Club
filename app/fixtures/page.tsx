import FixturesContent from '@/components/FixturesContent'

export default async function FixturesPage({ searchParams }: { searchParams: Promise<{ category?: string; team?: string }> }) {
  const { category, team } = await searchParams
  return <FixturesContent key={`${category}:${team}`} initialCategory={category === 'junior' || category === 'senior' ? category : 'all'} initialTeam={typeof team === 'string' ? team : undefined} />
}
