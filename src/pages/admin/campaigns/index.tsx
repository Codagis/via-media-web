import { RECEIVE, sum } from '@/components/admin/finance'
import { FilterSelect, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { CAMPAIGN_STATUS, date, money, RECEIVABLE_STATUS } from '@/shared/lib/format'
import { Badge, Card, Loading, PageHeader, Stat, StatusBadge, Table, Td, Th } from '@/shared/ui/kit'
import { Landmark, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { PAYER, payerOf, useCampaignValues, type Payer } from './container'
import './style.css'

export default function CampaignValues() {
  const { isLoading, open, overdue, search, payer, setPayer, state, setState, found, rows, states } = useCampaignValues()
  // Pela ordem do ciclo da campanha: aberta, ativa, concluída.
  return (
    <>
      <PageHeader title="Campanhas" subtitle="O que a Via Media tem a receber em cada campanha." />
      <div className="mb-5 grid grid-cols-2 gap-3">
        <Stat
          label="A receber"
          value={money(sum(open), 0)}
          sub={`${open.length} pagamento${open.length === 1 ? '' : 's'} em aberto`}
          icon={<Landmark className="size-4" />}
        />
        <Stat
          label="Em atraso"
          value={money(sum(overdue), 0)}
          sub={`${overdue.length} pagamento${overdue.length === 1 ? '' : 's'}`}
          icon={<TriangleAlert className="size-4" />}
          tone={overdue.length ? 'red' : 'green'}
        />
      </div>
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Campanha ou agência" />
        <FilterSelect
          label="Quem paga os participantes"
          all="Quem paga: todos"
          value={payer}
          onChange={setPayer}
          options={(Object.keys(PAYER) as Payer[]).map((k) => ({ value: k, label: PAYER[k], count: found.filter((r) => payerOf(r) === k).length }))}
        />
        <FilterSelect
          label="Estado"
          all="Todos os estados"
          value={state}
          onChange={setState}
          options={states.map((x) => ({ value: x, label: CAMPAIGN_STATUS[x][0], count: found.filter((r) => r.status === x).length }))}
        />
      </ListToolbar>
      <Card>
        {isLoading ? (
          <Loading />
        ) : !rows.length ? (
          <NoResults
            card={false}
            onClear={() => {
              search.setQ('')
              setPayer('')
              setState('')
            }}
          />
        ) : (
          <Table className="[&_table]:min-w-[820px]">
            <thead>
              <tr>
                <Th>Campanha</Th>
                <Th>Estado</Th>
                <Th>Quem paga os participantes</Th>
                <Th className="text-right">Taxa Via Media</Th>
                <Th className="text-right">Próxima prestação</Th>
                <Th>Data</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.campaignId}>
                  <Td className="font-semibold">
                    {r.title}
                    <span className="block text-[12px] font-normal text-muted">
                      {r.agencyName} · {r.vehiclesConfirmed}/{r.vehiclesRequired} vagas
                    </span>
                  </Td>
                  <Td>
                    <StatusBadge map={CAMPAIGN_STATUS} value={r.status} />
                  </Td>
                  <Td className="text-[13px]">{PAYER[payerOf(r)]}</Td>
                  <Td className="tabular text-right">{money(r.platformFee)}</Td>
                  <Td className="tabular text-right font-semibold">{r.receivable ? money(r.receivable.amount) : '—'}</Td>
                  <Td>
                    {r.receivable && (
                      <>
                        {date(r.receivable.dueOn)}
                        <span className="mt-1 block">
                          {r.receivable.declaredPaidAt && r.receivable.status !== 'PAID' ? (
                            <Badge tone="blue">A confirmar</Badge>
                          ) : (
                            <StatusBadge map={RECEIVABLE_STATUS} value={r.receivable.status} />
                          )}
                        </span>
                      </>
                    )}
                  </Td>
                  <Td className="text-right">
                    {r.paymentBy === 'VIA_MEDIA' && r.receivable && (
                      <Link to={`${RECEIVE}/${r.campaignId}`} className="text-[13px] font-semibold whitespace-nowrap text-electric">
                        Ver em A receber
                      </Link>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  )
}
