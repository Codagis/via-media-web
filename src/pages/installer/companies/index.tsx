import { baseOf, plural, unique } from '@/components/installer/area'
import { Card, Empty, Loading } from '@/shared/ui/kit'
import { Building2, ChevronRight, Wrench } from 'lucide-react'
import { Link } from 'react-router'
import { useCompanies } from './container'
import './style.css'

export default function Companies({ done }: { done: boolean }) {
  const { jobs, isLoading, agencies } = useCompanies({ done })
  if (isLoading) return <Loading />
  return (
    <div className="space-y-3">
      <h1 className="text-[15px] font-bold">Empresas de publicidade</h1>
      {agencies.map((id) => {
        const mine = jobs.filter((j) => j.campaign.agencyOrgId === id)
        return (
          <Link key={id} to={`${baseOf(done)}/empresa/${id}`}>
            <Card className="flex items-center gap-3 p-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-electric-50 text-electric">
                <Building2 className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-bold">{mine[0].campaign.agencyName}</p>
                <p className="text-[12px] text-muted">
                  {plural(unique(mine.map((j) => j.campaign.id)).length, 'campanha', 'campanhas')} · {plural(mine.length, 'viatura', 'viaturas')}
                </p>
              </div>
              <ChevronRight className="size-5 text-muted" />
            </Card>
          </Link>
        )
      })}
      {!agencies.length && (
        <Card>
          <Empty title={done ? 'Ainda nada concluído' : 'Sem trabalhos neste momento'} icon={<Wrench className="size-5" />}>
            {done ? undefined : 'As viaturas aparecem aqui 24 h antes da instalação, com o lembrete enviado ao participante.'}
          </Empty>
        </Card>
      )}
    </div>
  )
}
