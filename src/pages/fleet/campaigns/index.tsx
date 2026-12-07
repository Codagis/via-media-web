import { CampaignMiniFacts } from '@/components/common/CampaignFacts'
import { ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { acceptsParticipants, CAMPAIGN_STATUS, campaignName } from '@/shared/lib/format'
import { BrandLogo, Card, Empty, Loading, PageHeader, StatusBadge, Tabs } from '@/shared/ui/kit'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { useFleetCampaigns } from './container'
import './style.css'

export default function FleetCampaigns() {
  const { tab, setTab, campaigns, cvs, mineIds, search, inTab, list } = useFleetCampaigns()
  return (
    <>
      <PageHeader title="Campanhas" subtitle="As campanhas chegam por notificação e e-mail quando a frota tem veículos elegíveis." />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'available', label: 'Disponíveis', count: (campaigns.data ?? []).filter((c) => acceptsParticipants(c) && !mineIds.has(c.id)).length },
          { id: 'mine', label: 'Em que participo', count: mineIds.size },
        ]}
      />
      {campaigns.isLoading && <Loading />}
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Marca, campanha ou zona" />
      </ListToolbar>
      <div className="grid gap-3">
        {list.map((c) => {
          const mine = (cvs.data ?? []).filter((cv) => cv.campaignId === c.id)
          return (
            <Link key={c.id} to={`/fleet/campaigns/${c.id}`}>
              <Card className="flex items-center gap-4 p-4 transition-shadow hover:shadow-md">
                <BrandLogo src={c.logoUrl} name={c.advertiserName} color={c.brandColor} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-navy">{campaignName(c)}</p>
                    <StatusBadge map={CAMPAIGN_STATUS} value={c.status} />
                  </div>
                  <div className="mt-1">
                    <CampaignMiniFacts c={c} />
                  </div>
                </div>
                {tab === 'mine' && <span className="text-[13px] text-muted">{mine.length} veículo(s)</span>}
                <ChevronRight className="size-5 text-muted" />
              </Card>
            </Link>
          )
        })}
        {!campaigns.isLoading &&
          !list.length &&
          (inTab.length ? (
            <NoResults onClear={() => search.setQ('')} />
          ) : (
            <Card>
              <Empty title={tab === 'mine' ? 'Ainda não participa em campanhas' : 'Sem campanhas disponíveis'} />
            </Card>
          ))}
      </div>
    </>
  )
}
