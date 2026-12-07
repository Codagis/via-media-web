import { CampaignFacts } from '@/components/common/CampaignFacts'
import { OfferFlow } from '@/components/common/OfferFlow'
import { ParticipationCard, ParticipationTimeline } from '@/components/common/participation'
import { PAY } from '@/components/fleet/area'
import type { Campaign } from '@/shared/api/types'
import { CAMPAIGN_STATUS, campaignName, money, monthlyAmount, plusVat } from '@/shared/lib/format'
import { BrandLogo, Card, CardBody, CardHeader, ErrorBox, Loading, PageHeader, StatusBadge } from '@/shared/ui/kit'
import { HandCoins } from 'lucide-react'
import { Link } from 'react-router'
import { useCampaignRepassesLink, useFleetCampaignDetail } from './container'
import './style.css'

export default function FleetCampaignDetail() {
  const { campaign, cvs } = useFleetCampaignDetail()
  if (campaign.isLoading) return <Loading />
  if (campaign.error) return <ErrorBox error={campaign.error} />
  const c = campaign.data!
  return (
    <>
      <PageHeader
        back="/fleet/campaigns"
        title={
          <span className="flex items-center gap-3">
            <BrandLogo src={c.logoUrl} name={c.advertiserName} color={c.brandColor} /> {campaignName(c)}
          </span>
        }
        subtitle={<StatusBadge map={CAMPAIGN_STATUS} value={c.status} />}
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Condições da campanha" subtitle={`Valor: ${plusVat(monthlyAmount(c))} por mês em cada veículo`} />
            <CardBody>
              <CampaignFacts c={c} />
            </CardBody>
          </Card>
          {(cvs.data ?? []).length > 0 && (
            <div>
              <h2 className="mb-3 text-[15px] font-bold">Veículos da frota nesta campanha</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {cvs.data!.map((cv) => (
                  <div key={cv.id} className="space-y-2">
                    <ParticipationCard cv={cv} />
                    <details className="rounded-xl border border-line bg-white px-4 py-2">
                      <summary className="cursor-pointer text-[13px] font-semibold text-electric">Linha do tempo</summary>
                      <div className="py-3">
                        <ParticipationTimeline cv={cv} />
                      </div>
                    </details>
                  </div>
                ))}
              </div>
            </div>
          )}
          <CampaignRepassesLink c={c} />
        </div>
        <div className="lg:sticky lg:top-20 lg:self-start">
          <OfferFlow campaign={c} />
        </div>
      </div>
    </>
  )
}

function CampaignRepassesLink({ c }: { c: Campaign }) {
  const { company, d } = useCampaignRepassesLink({ c })
  if (!company.data?.payoutTracking || !d?.drivers.length) return null
  return (
    <Card>
      <CardHeader
        title="Repasses aos motoristas"
        subtitle={`${[...new Set(d.drivers.map((x) => x.name))].join(', ')} · ${d.rate == null ? 'valor por indicar' : `${money(d.rate)} por mês`}`}
        icon={<HandCoins className="size-4" />}
        actions={
          <Link to={`${PAY}/${c.id}`} className="text-[13px] font-semibold whitespace-nowrap text-electric">
            Abrir repasses
          </Link>
        }
      />
    </Card>
  )
}
