import { ProblemList } from '@/components/common/problems'
import { PageHeader } from '@/shared/ui/kit'
import './style.css'

export default function ProblemsPage({ base }: { base: string }) {
  return (
    <>
      <PageHeader
        title="Problemas"
        subtitle="Os problemas com pagamentos e os recibos recusados, numa conversa com a outra parte. Se não se resolver, peça ajuda à Via Media."
      />
      <ProblemList base={base} />
    </>
  )
}
