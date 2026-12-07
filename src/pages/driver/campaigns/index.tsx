import { CampaignMiniFacts } from '@/components/common/CampaignFacts'
import { SearchBox } from '@/components/common/listTools'
import { acceptsParticipants, CAMPAIGN_STATUS, campaignName } from '@/shared/lib/format'
import { BrandLogo, Card, Loading, Notice, StatusBadge, Tabs } from '@/shared/ui/kit'
import { Link } from 'react-router'
import { useDriverCampaigns } from './container'
import './style.css'

export default function DriverCampaigns() {
  const { independent, monthly, campaigns, cvs, search, tab, setTab } = useDriverCampaigns()
  // Como nas outras listas: abas, com as campanhas em que já participa primeiro (reunião de 24/11).
  if (campaigns.isLoading) return <Loading />
  const mine = new Set((cvs.data ?? []).map((cv) => cv.campaignId))
  const found = (campaigns.data ?? []).filter((c) => search.match(campaignName(c), c.targetZone))
  const available = found.filter((c) => acceptsParticipants(c) && !mine.has(c.id))
  const participating = found.filter((c) => mine.has(c.id))
  const Item = ({ c }: { c: (typeof available)[number] }) => (
    <Link to={`/driver/campaigns/${c.id}`}>
      <Card className="p-4">
        <div className="flex items-start gap-3">
          <BrandLogo src={c.logoUrl} name={c.advertiserName} color={c.brandColor} />
          <p className="min-w-0 flex-1 font-semibold text-navy">{campaignName(c)}</p>
          <StatusBadge map={CAMPAIGN_STATUS} value={c.status} />
        </div>
        {independent && <p className="tabular mt-1 text-lg font-bold text-electric">{monthly(c)}</p>}
        <div className="mt-1">
          <CampaignMiniFacts c={c} hideValue={!independent} />
        </div>
      </Card>
    </Link>
  )
  return (
    <div className="space-y-4">
      <SearchBox value={search.q} onChange={search.setQ} placeholder="Pesquisar campanha ou zona" />
      {independent && (
        <Tabs
          tabs={[
            { id: 'mine', label: 'Em que participa', count: participating.length },
            { id: 'open', label: 'Disponíveis', count: available.length },
          ]}
          value={tab}
          onChange={setTab}
        />
      )}
      {independent && tab === 'open' ? (
        available.length ? (
          available.map((c) => <Item key={c.id} c={c} />)
        ) : (
          <p className="text-sm text-muted">Sem campanhas novas para o seu veículo. Avisamos por notificação e e-mail.</p>
        )
      ) : participating.length ? (
        participating.map((c) => <Item key={c.id} c={c} />)
      ) : (
        <p className="text-sm text-muted">Ainda não participa em nenhuma.{independent && available.length ? ' Veja as disponíveis.' : ''}</p>
      )}
      {!independent && <Notice tone="neutral">As campanhas são aceites pelo gestor da sua frota. Aqui vê aquelas em que o seu veículo participa.</Notice>}
    </div>
  )
}
