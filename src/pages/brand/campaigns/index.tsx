import { FilterSelect, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { CAMPAIGN_STATUS, campaignName, date, dateTime, money, RECEIVABLE_STATUS } from '@/shared/lib/format'
import { BrandLogo, Card, Empty, ErrorBox, Loading, PageHeader, Progress, StatusBadge } from '@/shared/ui/kit'
import { ChevronRight, Megaphone } from 'lucide-react'
import { Link } from 'react-router'
import { useCampaignsPage } from './container'
import './style.css'

export default function CampaignsPage() {
  const { data, isLoading, error, payments, running, search, group, setGroup, groupOf, found, list } = useCampaignsPage()
  // Em curso (inscrições), depois as ativas e as terminadas; dentro de cada grupo, a mais recente primeiro.
  return (
    <>
      <PageHeader
        title="As minhas campanhas"
        subtitle={`${data.length} campanha${data.length === 1 ? '' : 's'} · ${running} ativa${running === 1 ? '' : 's'}. Veículos em circulação, quilómetros, fotos da instalação e pagamento combinado.`}
      />
      {isLoading && <Loading />}
      {error && <ErrorBox error={error} />}
      {data.length > 0 && (
        <ListToolbar>
          <SearchBox value={search.q} onChange={search.setQ} placeholder="Campanha, zona ou agência" />
          <FilterSelect
            label="Estado"
            all="Todos os estados"
            value={group}
            onChange={setGroup}
            options={[
              { value: 'starting', label: 'Em curso', count: found.filter((c) => groupOf(c.status) === 'starting').length },
              { value: 'running', label: 'Ativas', count: found.filter((c) => groupOf(c.status) === 'running').length },
              { value: 'ended', label: 'Terminadas', count: found.filter((c) => groupOf(c.status) === 'ended').length },
            ]}
          />
        </ListToolbar>
      )}
      {data.length > 0 && !list.length && (
        <NoResults
          onClear={() => {
            search.setQ('')
            setGroup('')
          }}
        />
      )}
      {!isLoading && !data.length && (
        <Card>
          <Empty title="Ainda sem campanhas" icon={<Megaphone className="size-5" />}>
            As campanhas lançadas pela empresa de publicidade em nome da sua marca aparecem aqui.
          </Empty>
        </Card>
      )}
      <div className="grid gap-3">
        {list.map((c) => {
          const payment = payments.data?.find((p) => p.campaignId === c.id && p.amount > 0)
          return (
            <Link key={c.id} to={`/brand/campaigns/${c.id}`}>
              <Card className="group flex flex-col gap-4 p-5 transition-shadow hover:shadow-md md:flex-row md:items-center">
                <BrandLogo src={c.logoUrl} name={c.advertiserName} color={c.brandColor} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[16px] font-semibold text-navy">{campaignName(c)}</h3>
                    <StatusBadge map={CAMPAIGN_STATUS} value={c.status} />
                  </div>
                  <p className="mt-1 text-[13px] text-muted">
                    {date(c.startsOn)} → {date(c.endsOn)} · {c.targetZone} · {c.agencyName}
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted">
                    {c.startedAt ? `Iniciada ${dateTime(c.startedAt)}` : 'Inicia quando o instalador der baixa em todos os veículos'}
                    {c.completedAt ? ` · Concluída ${dateTime(c.completedAt)}` : ''}
                  </p>
                  {payment && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] font-semibold text-navy">
                      Pagamento: {money(payment.amount)} até {date(payment.dueOn)} <StatusBadge map={RECEIVABLE_STATUS} value={payment.status} />
                    </p>
                  )}
                </div>
                <div className="w-full md:w-56">
                  <div className="mb-1 flex justify-between text-[12px] text-muted">
                    <span>Vagas</span>
                    <span className="tabular font-semibold text-navy">
                      {c.vehiclesConfirmed}/{c.vehiclesRequired}
                    </span>
                  </div>
                  <Progress value={c.vehiclesConfirmed} max={c.vehiclesRequired} />
                </div>
                <ChevronRight className="size-5 text-muted transition-transform group-hover:translate-x-0.5 max-md:hidden" />
              </Card>
            </Link>
          )
        })}
      </div>
    </>
  )
}
