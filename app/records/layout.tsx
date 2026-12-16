import ModuleGate from '@/components/ModuleGate'

export const dynamic = 'force-dynamic'

export default async function Layout({ children }: { children: React.ReactNode }) {
  return <ModuleGate module="scoring">{children}</ModuleGate>
}
