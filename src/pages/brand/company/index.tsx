import { CompanyDataCard, CompanyDocumentsCard } from '@/components/common/company'
import { PageHeader } from '@/shared/ui/kit'
import './style.css'

export default function CompanyPage() {
  return (
    <>
      <PageHeader title="Dados da empresa" subtitle="Os dados e os documentos da sua marca." />
      <div className="grid gap-5 lg:grid-cols-2">
        <CompanyDataCard />
        <CompanyDocumentsCard />
      </div>
    </>
  )
}
