import { CampaignMiniFacts } from '@/components/common/CampaignFacts'
import { ParticipationCard } from '@/components/common/participation'
import { acceptsParticipants, campaignName, money } from '@/shared/lib/format'
import { Badge, BrandLogo, Card, Empty, Loading, Notice, PageHeader, Stat } from '@/shared/ui/kit'
import { Banknote, Car, Megaphone, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { ATTENTION, useFleetHome } from './container'
import './style.css'

export default function FleetHome() {
  const { vehicles, cvs, campaigns, offers, elig } = useFleetHome()
  if (vehicles.isLoading || cvs.isLoading) return <Loading />
  const v = vehicles.data ?? []
  const attention = (cvs.data ?? []).filter((cv) => ATTENTION.includes(cv.status))
  const offeredIds = new Set((offers.data ?? []).filter((o) => o.status !== 'PLEDGED').map((o) => o.campaignId))
  const available = (campaigns.data ?? []).filter((c) => acceptsParticipants(c) && !offeredIds.has(c.id))
  const pendingOffers = (offers.data ?? []).filter((o) => o.status === 'ACCEPTED')
  const inCampaign = new Set((cvs.data ?? []).filter((cv) => ['ACTIVE', 'INSTALLED'].includes(cv.status)).map((cv) => cv.vehicleId))
  return (
    <>
      <PageHeader title="Painel da frota" subtitle="Confirmações, campanhas novas e valores a receber." />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Veículos ativos"
          value={`${v.filter((x) => x.status === 'ACTIVE').length}/${v.length}`}
          sub={`${v.filter((x) => x.status === 'PENDING_DOCS').length} com documentos pendentes`}
          icon={<Car className="size-4" />}
        />
        <Stat label="Em campanha" value={inCampaign.size} sub="veículos com vinil aplicado" icon={<Megaphone className="size-4" />} tone="green" />
        <Stat
          label="Ações pendentes"
          value={attention.length + pendingOffers.length}
          sub="confirmações e ofertas"
          icon={<TriangleAlert className="size-4" />}
          tone={attention.length ? 'amber' : 'neutral'}
        />
        <Stat
          label="Pode pedir"
          value={money(
            (elig.data ?? []).filter((e) => e.eligible).reduce((s, e) => s + e.estimatedAmount, 0),
            0,
          )}
          sub="em pagamentos disponíveis"
          icon={<Banknote className="size-4" />}
          tone="teal"
        />
      </div>
      {pendingOffers.length > 0 && (
        <Notice tone="blue" className="mb-4" title="Ofertas por concluir">
          {pendingOffers.map((o) => (
            <Link key={o.id} to={`/fleet/campaigns/${o.campaignId}`} className="block font-semibold underline">
              {campaigns.data?.find((c) => c.id === o.campaignId)?.title}: falta indicar as matrículas
            </Link>
          ))}
        </Notice>
      )}
      <h2 className="mb-3 text-[15px] font-bold">Confirmações e instalações</h2>
      {attention.length ? (
        <div className="mb-8 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {attention.map((cv) => (
            <div key={cv.id}>
              <p className="mb-1 truncate text-[12px] font-semibold text-muted">{cv.campaignTitle}</p>
              <ParticipationCard cv={cv} />
            </div>
          ))}
        </div>
      ) : (
        <Card className="mb-8">
          <Empty title="Nada pendente">Os carros que envia para uma campanha já ficam confirmados. O lembrete de 24h aparece aqui.</Empty>
        </Card>
      )}
      <h2 className="mb-3 text-[15px] font-bold">Novas campanhas para a sua frota</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {available.map((c) => (
          <Link key={c.id} to={`/fleet/campaigns/${c.id}`}>
            <Card className="p-4 transition-shadow hover:shadow-md">
              <div className="flex items-start gap-3">
                <BrandLogo src={c.logoUrl} name={c.advertiserName} color={c.brandColor} />
                <p className="min-w-0 flex-1 font-semibold text-navy">{campaignName(c)}</p>
                <Badge tone="blue">{c.vehiclesRequired - c.vehiclesConfirmed} vagas</Badge>
              </div>
              <div className="mt-2">
                <CampaignMiniFacts c={c} />
              </div>
            </Card>
          </Link>
        ))}
        {!available.length && <p className="text-sm text-muted">Sem campanhas novas de momento.</p>}
      </div>
    </>
  )
}
