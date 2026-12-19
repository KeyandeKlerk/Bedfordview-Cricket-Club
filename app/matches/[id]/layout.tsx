import ModuleGate from '@/components/ModuleGate'

export default async function MatchLayout({ children }: { children: React.ReactNode }) {
  return <ModuleGate module="matches">{children}</ModuleGate>
}
