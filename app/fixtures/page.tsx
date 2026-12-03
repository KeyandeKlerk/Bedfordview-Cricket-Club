import FixturesContent from '@/components/FixturesContent'

export default async function FixturesPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const { category } = await searchParams
  return <FixturesContent initialCategory={category === 'junior' || category === 'senior' ? category : 'all'} />
}
