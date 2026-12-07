import { PaymentCampaignList, plural, type PayCampaignRow, type Todo } from '@/components/common/paymentCampaigns'
import { PAY } from '@/components/fleet/area'
import { date } from '@/shared/lib/format'
import { ErrorBox, Loading, Notice, PageHeader } from '@/shared/ui/kit'
import { HandCoins } from 'lucide-react'
import { Link } from 'react-router'
import { useRepassesPage } from './container'
import './style.css'

export default function RepassesPage() {
  const { company, list } = useRepassesPage()
  if (list.isLoading || company.isLoading) return <Loading />
  if (list.error) return <ErrorBox error={list.error} />
  const rows = (list.data ?? []).map((r): PayCampaignRow => {
    const unpaid = r.months - r.paid
    const todo: Todo[] = []
    if (r.rate == null) todo.push({ label: 'Indicar o valor', tone: 'amber' })
    else if (unpaid) todo.push({ label: `${plural(unpaid, 'repasse', 'repasses')} por pagar`, tone: 'blue' })
    return {
      id: r.campaignId,
      title: r.campaignTitle,
      sub: `${r.drivers.join(', ')} · ${date(r.startsOn)} → ${date(r.endsOn)}`,
      done: r.done,
      todo,
      open: r.toPay,
      settled: r.paidTotal,
      date: r.done ? r.endsOn : null,
    }
  })
  return (
    <>
      <PageHeader
        title="A pagar"
        subtitle="Os repasses aos motoristas: os de carro próprio e os independentes associados. Entre na campanha para indicar o valor por mês, igual para todos, e marcar o que já pagou."
      />
      {company.data?.payoutTracking ? (
        <PaymentCampaignList
          rows={rows}
          base={PAY}
          openLabel="Por pagar"
          empty="Aparecem aqui as campanhas em que a frota tem motoristas com carro próprio ou independentes associados."
        />
      ) : (
        <Notice tone="neutral" icon={<HandCoins className="size-4" />} title="Repasses desligados">
          Os repasses aos motoristas são opcionais. Para os controlar aqui, ligue-os em{' '}
          <Link to="/fleet/company" className="font-semibold text-electric">
            Empresa
          </Link>
          .
        </Notice>
      )}
    </>
  )
}
