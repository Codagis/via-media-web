import { CampaignFacts } from '@/components/common/CampaignFacts'
import { OfferFlow } from '@/components/common/OfferFlow'
import { ParticipationCard, ParticipationTimeline } from '@/components/common/participation'
import { campaignName, date } from '@/shared/lib/format'
import { BrandLogo, Card, CardBody, ErrorBox, Loading, Notice } from '@/shared/ui/kit'
import { Link } from 'react-router'
import { useDriverCampaign } from './container'
import './style.css'

export default function DriverCampaign() {
  const { independent, monthly, campaign, cvs } = useDriverCampaign()
  if (campaign.isLoading) return <Loading />
  if (campaign.error) return <ErrorBox error={campaign.error} />
  const c = campaign.data!
  return (
    <div className="space-y-4">
      <Link to="/driver/campaigns" className="text-[13px] font-semibold text-electric">
        ← Campanhas
      </Link>
      <div>
        <BrandLogo src={c.logoUrl} name={c.advertiserName} color={c.brandColor} className="mb-2" />
        <h1 className="text-xl font-bold">{campaignName(c)}</h1>
        {independent && <p className="tabular text-2xl font-bold text-electric">{monthly(c)}</p>}
      </div>
      {(cvs.data ?? []).map((cv) => (
        <div key={cv.id} className="space-y-2">
          <ParticipationCard cv={cv} />
          <Card className="p-4">
            <ParticipationTimeline cv={cv} />
          </Card>
        </div>
      ))}
      {independent && !(cvs.data ?? []).length && <OfferFlow campaign={c} independent />}
      {independent ? (
        <Card>
          <CardBody>
            <CampaignFacts c={c} compact />
          </CardBody>
        </Card>
      ) : (
        <Notice tone="blue" title="Instalação">
          {date(c.installation.date)} às {c.installation.time} em {c.installation.location}. Durante a campanha, mantenha o GPS ligado.
        </Notice>
      )}
    </div>
  )
}
