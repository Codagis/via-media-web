import { SearchBox } from '@/components/common/listTools'
import { baseOf } from '@/components/installer/area'
import type { InstallerJob } from '@/shared/api/types'
import { date } from '@/shared/lib/format'
import { Badge, Card, Loading, Notice, Tabs } from '@/shared/ui/kit'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { useDoneBadge, useJobCard, usePlates } from './container'
import './style.css'

export default function Plates({ done }: { done: boolean }) {
  const { agency, isLoading, tab, setTab, search, rows, hasRemoval, list } = usePlates({ done })
  // A remoção só existe quando a campanha a prevê.
  if (isLoading) return <Loading />
  return (
    <div className="space-y-3">
      <Link to={`${baseOf(done)}/empresa/${agency}`} className="text-[13px] font-semibold text-electric">
        ← Campanhas
      </Link>
      {rows[0] && (
        <h1 className="text-[15px] font-bold">
          {rows[0].campaign.advertiserName.split(',')[0]} — {rows[0].campaign.title}
        </h1>
      )}
      {hasRemoval && (
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'INSTALL', label: 'Instalações', count: rows.filter((j) => j.type === 'INSTALL').length },
            { id: 'REMOVAL', label: 'Remoções', count: rows.filter((j) => j.type === 'REMOVAL').length },
          ]}
        />
      )}
      {rows.length > 3 && <SearchBox value={search.q} onChange={search.setQ} placeholder="Matrícula, motorista ou conta" />}
      {list.map((j) => (
        <JobCard key={j.id} job={j} />
      ))}
      {!list.length && <Notice tone="neutral">{search.active ? 'Nenhuma viatura com esta pesquisa.' : 'Sem viaturas nesta lista.'}</Notice>}
    </div>
  )
}

function DoneBadge({ job: j }: { job: InstallerJob }) {
  const { status } = useDoneBadge({ job: j })
  if (status === 'REJECTED_DAMAGE') return <Badge tone="red">Recusado</Badge>
  if (status === 'NO_SHOW') return <Badge tone="red">Não compareceu</Badge>
  return <Badge tone="green">Feito</Badge>
}

function JobCard({ job: j }: { job: InstallerJob }) {
  const { cv } = useJobCard({ job: j })
  return (
    <Link to={`/installer/jobs/${encodeURIComponent(j.id)}`}>
      <Card className="flex items-center gap-3 p-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-[15px] font-bold">{cv.plate}</p>
            {j.done ? <DoneBadge job={j} /> : j.type === 'REMOVAL' && <Badge tone="blue">Remover</Badge>}
          </div>
          <p className="truncate text-[12px] text-muted">{cv.vehicleLabel}</p>
          <p className="text-[12px] font-semibold text-graphite">
            {date(j.scheduled.date)} · {j.scheduled.time}
          </p>
        </div>
        <ChevronRight className="size-5 text-muted" />
      </Card>
    </Link>
  )
}
