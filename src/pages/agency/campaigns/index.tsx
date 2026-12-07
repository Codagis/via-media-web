import { ListToolbar, SearchBox } from '@/components/common/listTools'
import { CAMPAIGN_STATUS, campaignName, date, money, monthlyAmount, num } from '@/shared/lib/format'
import { BrandLogo, Button, Card, Empty, ErrorBox, Loading, PageHeader, Progress, Stat, StatusBadge, Tabs } from '@/shared/ui/kit'
import { CalendarClock, Car, ChevronRight, Gauge, Megaphone, Plus, UserX } from 'lucide-react'
import { Link } from 'react-router'
import { GROUP_ORDER, groupOf, GROUPS, useCampaignsPage } from './container'
import './style.css'

export default function CampaignsPage() {
  const { data, isLoading, error, overview, setSearch, q, setQ, group, found, list, active } = useCampaignsPage()
  // Dentro de cada grupo, a mais recente primeiro.
  return (
    <>
      <PageHeader
        title="Campanhas"
        subtitle={`${data.length} campanhas · ${active} ativa${active === 1 ? '' : 's'}`}
        actions={
          <Link to="/agency/campaigns/new">
            <Button icon={<Plus className="size-4" />}>Nova campanha</Button>
          </Link>
        }
      />
      {overview.data && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            label="Taxa de no-show"
            value={`${num(overview.data.noShowRate, 1)}%`}
            sub="sobre as confirmações finais"
            icon={<UserX className="size-4" />}
            tone={overview.data.noShowRate ? 'amber' : 'green'}
          />
          <Stat
            label="Preenchimento médio"
            value={overview.data.avgFillHours === null ? '—' : `${num(overview.data.avgFillHours / 24, 1)} dias`}
            sub="da publicação às vagas cheias"
            icon={<CalendarClock className="size-4" />}
          />
          <Stat label="Veículos a rodar" value={num(overview.data.activeVehicles)} sub="em campanhas ativas" icon={<Car className="size-4" />} tone="green" />
          <Stat label="Km acumulados" value={num(overview.data.kmTotal)} sub="em todas as campanhas" icon={<Gauge className="size-4" />} tone="teal" />
        </div>
      )}
      {isLoading && <Loading />}
      {error && <ErrorBox error={error} />}
      {data.length > 0 && (
        <>
          <Tabs
            value={group}
            onChange={(g) => setSearch(g === 'all' ? {} : { estado: g }, { replace: true })}
            tabs={[
              { id: 'all' as const, label: 'Todas', count: found.length },
              ...GROUP_ORDER.map((g) => ({ id: g, label: GROUPS[g].label, count: found.filter((c) => groupOf(c) === g).length })),
            ]}
          />
          <ListToolbar>
            <SearchBox value={q} onChange={setQ} placeholder="Marca, campanha ou zona" />
          </ListToolbar>
        </>
      )}
      {data.length > 0 && !list.length && (
        <Card>
          <Empty title="Nenhuma campanha" icon={<Megaphone className="size-5" />}>
            Nenhuma campanha com estes filtros.
          </Empty>
        </Card>
      )}
      {!isLoading && !data.length && (
        <Card>
          <Empty
            title="Ainda sem campanhas"
            icon={<Megaphone className="size-5" />}
            action={
              <Link to="/agency/campaigns/new">
                <Button>Criar a primeira</Button>
              </Link>
            }
          >
            Comece pelo inventário potencial para ver quantos veículos existem na região.
          </Empty>
        </Card>
      )}
      <div className="grid gap-3">
        {list.map((c) => (
          <Link key={c.id} to={c.status === 'DRAFT' ? `/agency/campaigns/${c.id}/edit` : `/agency/campaigns/${c.id}`}>
            <Card className="group flex flex-col gap-4 p-5 transition-shadow hover:shadow-md md:flex-row md:items-center">
              <BrandLogo src={c.logoUrl} name={c.advertiserName} color={c.brandColor} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[16px] font-semibold text-navy">{campaignName(c)}</h3>
                  <StatusBadge map={CAMPAIGN_STATUS} value={c.status} />
                </div>
                <p className="mt-1 text-[13px] text-muted">
                  {date(c.startsOn)} → {date(c.endsOn)} · {c.targetZone} · {money(monthlyAmount(c))} + IVA por mês em cada veículo
                </p>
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
        ))}
      </div>
    </>
  )
}
