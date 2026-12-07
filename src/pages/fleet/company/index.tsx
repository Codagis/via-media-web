import { CompanyDataCard, CompanyDocumentsCard } from '@/components/common/company'
import { IbanCard } from '@/components/common/payments'
import { Card, CardBody, CardHeader, Checkbox, PageHeader } from '@/shared/ui/kit'
import { HandCoins } from 'lucide-react'
import { usePayoutTrackingCard } from './container'
import './style.css'

export default function CompanyPage() {
  return (
    <>
      <PageHeader
        title="Empresa"
        subtitle="A Via Media paga à frota, e a frota faz o repasse aos motoristas. Por isso, os dados e documentos são os da empresa."
      />
      <div className="grid gap-5 lg:grid-cols-2">
        <CompanyDataCard />
        <div className="space-y-5">
          <IbanCard />
          <PayoutTrackingCard />
          <CompanyDocumentsCard />
        </div>
      </div>
    </>
  )
}

function PayoutTrackingCard() {
  const { company, save } = usePayoutTrackingCard()
  if (!company.data) return null
  return (
    <Card>
      <CardHeader title="Repasses aos motoristas" subtitle="Para os motoristas que trabalham com carro próprio." icon={<HandCoins className="size-4" />} />
      <CardBody>
        <Checkbox
          checked={!!company.data.payoutTracking}
          onChange={(v) => save.mutate(v)}
          label="Usar o controlo de repasses da Via Media"
          description="Mostra o que tem a pagar a cada motorista, por mês, para marcar como pago. É opcional."
        />
      </CardBody>
    </Card>
  )
}
