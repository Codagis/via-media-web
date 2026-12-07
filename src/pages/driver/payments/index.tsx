import { latest, PaymentCampaignHeader, PaymentCampaignList, plural, sumOpen, type PayCampaignRow, type Todo } from '@/components/common/paymentCampaigns'
import { IssueNote, ReportIssueButton } from '@/components/common/paymentIssue'
import { PayoutList, ReceiveOpen, receiveRow, receiveSplit } from '@/components/common/payments'
import { qk } from '@/shared/api/endpoints'
import type { DriverPayment, FleetRepasse } from '@/shared/api/types'
import { date, money } from '@/shared/lib/format'
import { Badge, Card, ErrorBox, Loading, Tabs } from '@/shared/ui/kit'
import { HandCoins } from 'lucide-react'
import { Navigate } from 'react-router'
import { monthLabel, PAY, useDriverPayments } from './container'
import './style.css'

export default function DriverPayments() {
  const { route, data, fleets } = useDriverPayments()
  if (data.loading || fleets.isLoading) return <Loading />
  if (data.error || fleets.error) return <ErrorBox error={data.error ?? fleets.error} />
  const byFleet = fleets.data ?? []
  if (route.inList) {
    const rows = new Map<string, PayCampaignRow>()
    for (const c of data.campaigns) rows.set(c.campaignId, receiveRow(c, data.payouts, data.elig))
    for (const r of byFleet) {
      const unpaid = r.items.filter((x) => !x.paidAt)
      const todo: Todo[] =
        r.rate == null
          ? [{ label: 'A frota ainda vai indicar o valor', tone: 'neutral' }]
          : unpaid.length
            ? [{ label: `${plural(unpaid.length, 'mês', 'meses')} por receber da frota`, tone: 'blue' }]
            : []
      const open = sumOpen(unpaid.map((x) => ({ amount: x.amount ?? 0 })))
      const settled = sumOpen(r.items.filter((x) => x.paidAt).map((x) => ({ amount: x.amount ?? 0 })))
      const paidOn = r.done ? latest(r.items.map((x) => x.paidAt)) : null
      const prev = rows.get(r.campaignId)
      rows.set(
        r.campaignId,
        prev
          ? {
              ...prev,
              sub: `${prev.sub} · pela frota ${r.fleetName}`,
              todo: [...prev.todo, ...todo],
              open: prev.open + open,
              settled: (prev.settled ?? 0) + settled,
              done: prev.done && r.done,
              date: prev.done && r.done ? latest([prev.date, paidOn]) : prev.date,
            }
          : { id: r.campaignId, title: r.campaignTitle, sub: `Pela frota ${r.fleetName}`, done: r.done, todo, open, settled, date: paidOn },
      )
    }
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-bold">Pagamentos</h1>
          <p className="mt-1 text-[13px] text-muted">
            O que recebe em cada campanha. Entre na campanha para enviar o recibo verde e acompanhar o pagamento. O IBAN fica em Dados.
          </p>
        </div>
        <PaymentCampaignList
          mobile
          rows={[...rows.values()]}
          base={PAY}
          openLabel="Por receber"
          empty="As campanhas aparecem aqui depois da instalação do vinil."
        />
      </div>
    )
  }
  const id = route.campaignId ?? ''
  const camp = data.campaigns.find((c) => c.campaignId === id)
  const fleet = byFleet.filter((r) => r.campaignId === id)
  if (!camp && !fleet.length) return <Navigate to={PAY} replace />
  const { open, received } = receiveSplit(data.payouts, (x) => x === id)
  const elig = data.elig.filter((e) => e.campaignId === id && e.installment !== null)
  const fleetOpen = fleet.flatMap((r) => r.items.filter((x) => !x.paidAt))
  const fleetPaid = fleet.flatMap((r) => r.items.filter((x) => x.paidAt))
  const sub = [camp && `Paga: ${camp.payerName}`, ...fleet.map((r) => `pela frota ${r.fleetName}`)].filter(Boolean).join(' · ')
  return (
    <div>
      <PaymentCampaignHeader
        base={PAY}
        area="A receber"
        title={camp?.title ?? fleet[0].campaignTitle}
        sub={sub}
        done={(camp ? camp.receiveDone : true) && fleet.every((r) => r.done)}
        doneText="Já recebeu tudo nesta campanha."
      />
      <Tabs
        value={route.tab}
        onChange={route.setTab}
        tabs={[
          { id: 'open', label: 'A receber', count: open.length + elig.filter((e) => e.eligible).length + fleetOpen.length },
          { id: 'received', label: 'Recebidos', count: received.length + fleetPaid.length },
        ]}
      />
      {route.tab === 'open' ? (
        <div className="space-y-4">
          {camp && <ReceiveOpen elig={elig} list={open} />}
          {fleet.map((r) => (
            <FleetMonths
              key={r.fleetOrgId}
              r={r}
              items={r.items.filter((x) => !x.paidAt)}
              empty="Nada por receber da frota: o que já recebeu está em Recebidos."
            />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {camp && <PayoutList list={received} empty="Ainda nada recebido nesta campanha" />}
          {fleet.map((r) => (
            <FleetMonths key={r.fleetOrgId} r={r} items={r.items.filter((x) => x.paidAt)} empty="A frota ainda não marcou nenhum mês como pago." />
          ))}
        </div>
      )}
    </div>
  )
}

function FleetMonths({ r, items, empty }: { r: FleetRepasse; items: DriverPayment[]; empty: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-muted">
            Pela frota {r.fleetName} · {r.plate}
          </p>
          <p className="tabular text-xl font-bold text-navy">{r.rate != null ? `${money(r.rate)} por mês` : 'Valor por indicar'}</p>
          <p className="text-[12px] text-muted">A frota recebe o pagamento da campanha e paga-lhe um valor por mês.</p>
        </div>
        <HandCoins className="size-5 shrink-0 text-electric" />
      </div>
      {items.length > 0 ? (
        <ul className="mt-3 divide-y divide-line rounded-[10px] border border-line text-[13px]">
          {items.map((x) => (
            <li key={x.key} className="px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="first-letter:uppercase">{monthLabel(x.month)}</span>
                <span className="flex items-center gap-2">
                  <span className="tabular font-semibold">{x.amount == null ? 'Por indicar' : money(x.amount)}</span>
                  <Badge tone={x.paidAt ? 'green' : 'neutral'}>{x.paidAt ? 'Pago' : 'Por receber'}</Badge>
                </span>
              </div>
              {/* A frota marcou como pago: se o dinheiro não chegou (ou veio outro valor), abre uma conversa com ela. */}
              {x.paidAt && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] text-muted">
                    Pago a {date(x.paidAt)} pela frota
                    <IssueNote issue={x.issue} />
                  </span>
                  <ReportIssueButton kind="REPASSE" id={x.key} payer={r.fleetName} issue={x.issue} invalidate={[qk.myFleetRepasses]} />
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[12px] text-muted">{empty}</p>
      )}
    </Card>
  )
}
