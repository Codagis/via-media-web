import { baseOf, plural, unique } from '@/components/installer/area'
import { BrandLogo, Card, Loading, Notice } from '@/shared/ui/kit'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { useCampaigns } from './container'
import './style.css'

export default function Campaigns({ done }: { done: boolean }) {
  const { agency, isLoading, mine } = useCampaigns({ done })
  if (isLoading) return <Loading />
  return (
    <div className="space-y-3">
      <Link to={baseOf(done)} className="text-[13px] font-semibold text-electric">
        ← Empresas
      </Link>
      <h1 className="text-[15px] font-bold">{mine[0]?.campaign.agencyName ?? 'Campanhas'}</h1>
      {unique(mine.map((j) => j.campaign.id)).map((id) => {
        const rows = mine.filter((j) => j.campaign.id === id)
        const c = rows[0].campaign
        return (
          <Link key={id} to={`${baseOf(done)}/empresa/${agency}/campanha/${id}`}>
            <Card className="flex items-center gap-3 p-4">
              <BrandLogo src={c.logoUrl} name={c.advertiserName} color={c.brandColor} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-bold">
                  {c.advertiserName.split(',')[0]} — {c.title}
                </p>
                <p className="text-[12px] text-muted">{plural(rows.length, 'viatura', 'viaturas')}</p>
              </div>
              <ChevronRight className="size-5 text-muted" />
            </Card>
          </Link>
        )
      })}
      {!mine.length && <Notice tone="neutral">Sem campanhas desta empresa neste momento.</Notice>}
    </div>
  )
}
