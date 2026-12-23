import { ProblemList } from '@/components/common/problems'
import { PageHeader } from '@/shared/ui/kit'
import { useProblemsPage } from './container'
import './style.css'

export default function ProblemsPage({ base }: { base: string }) {
  const { problems } = useProblemsPage()
  return (
    <>
      <PageHeader
        title="Problemas"
        subtitle="Os problemas com pagamentos e os recibos recusados, numa conversa com a outra parte. Se não se resolver, peça ajuda à Via Media."
      />
      <ProblemList base={base} state={problems} />
    </>
  )
}
