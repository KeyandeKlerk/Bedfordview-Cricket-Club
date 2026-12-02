import ResultsContent from '@/components/ResultsContent'

export default async function ResultsPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const { category } = await searchParams
  return <ResultsContent initialCategory={category === 'junior' || category === 'senior' ? category : 'all'} />
}
