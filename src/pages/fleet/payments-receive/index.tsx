import { PaymentCampaignHeader, PaymentCampaignList } from '@/components/common/paymentCampaigns'
import { PaymentsIntro, PayoutList, ReceiveOpen, receiveRow, receiveSplit } from '@/components/common/payments'
import { RECEIVE } from '@/components/fleet/area'
import { ErrorBox, Loading, PageHeader, Tabs } from '@/shared/ui/kit'
import { Navigate } from 'react-router'
import { useReceivePage } from './container'
import './style.css'

export default function ReceivePage() {
  const { route, data } = useReceivePage()
  if (data.loading) return <Loading />
  if (data.error) return <ErrorBox error={data.error} />
  if (route.inList)
    return (
      <>
        <PageHeader
          title="A receber"
          subtitle="O que a frota recebe em cada campanha: um pagamento único com todos os veículos. Entre na campanha para enviar a fatura-recibo e acompanhar o pagamento."
        />
        <PaymentCampaignList
          rows={data.campaigns.map((c) => receiveRow(c, data.payouts, data.elig, true))}
          base={RECEIVE}
          openLabel="Por receber"
          empty="As campanhas aparecem aqui depois da instalação do vinil."
        />
        <div className="mt-5 max-w-2xl">
          <PaymentsIntro fleet />
        </div>
      </>
    )
  const camp = data.campaigns.find((c) => c.campaignId === route.campaignId)
  if (!camp) return <Navigate to={RECEIVE} replace />
  const { open, received } = receiveSplit(data.payouts, (id) => id === camp.campaignId)
  const elig = data.elig.filter((e) => e.campaignId === camp.campaignId && e.installment !== null)
  return (
    <>
      <PaymentCampaignHeader
        base={RECEIVE}
        area="A receber"
        title={camp.title}
        sub={`Paga: ${camp.payerName}`}
        done={camp.receiveDone}
        doneText="A frota já recebeu todas as prestações desta campanha."
      />
      <Tabs
        value={route.tab}
        onChange={route.setTab}
        tabs={[
          { id: 'open', label: 'A receber', count: open.length + elig.filter((e) => e.eligible).length },
          { id: 'received', label: 'Recebidos', count: received.length },
        ]}
      />
      {route.tab === 'open' ? <ReceiveOpen fleet elig={elig} list={open} /> : <PayoutList fleet list={received} empty="Ainda nada recebido nesta campanha" />}
    </>
  )
}
