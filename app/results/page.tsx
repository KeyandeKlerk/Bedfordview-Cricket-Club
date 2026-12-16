import ResultsContent from '@/components/ResultsContent'

export default async function ResultsPage({ searchParams }: { searchParams: Promise<{ category?: string; team?: string }> }) {
  const { category, team } = await searchParams
  return <ResultsContent key={`${category}:${team}`} initialCategory={category === 'junior' || category === 'senior' ? category : 'all'} initialTeam={typeof team === 'string' ? team : undefined} />
}
