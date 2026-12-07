import { ClearFilters, DateFilter, FilterSelect, SearchBox, useDateFilter, useParamState } from '@/components/common/listTools'
import { date, money, type Tone } from '@/shared/lib/format'
import { Badge, Button, Card, cn, Empty, Notice, PageHeader, Table, Td, Th } from '@/shared/ui/kit'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, CircleCheck, Layers, Megaphone } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'

export interface Todo {
  label: string
  tone: Tone
}

export interface PayCampaignRow {
  id: string
  title: string
  /** Por baixo do título: quem paga, quem recebe, a agência. */
  sub?: string
  done: boolean
  todo: Todo[]
  /** O valor ainda em aberto (por receber ou por pagar). */
  open: number
  /** O que já foi recebido (ou pago): é o valor que fica à vista quando a campanha está concluída. */
  settled?: number
  /** Em curso: a próxima data (prestação, pagamento). Concluída: a data em que ficou tudo pago. */
  date?: string | null
}

export const latest = (dates: (string | null | undefined)[]) =>
  dates
    .filter((d): d is string => !!d)
    .sort()
    .at(-1) ?? null

export const earliest = (dates: (string | null | undefined)[]) =>
  dates
    .filter((d): d is string => !!d)
    .sort()
    .at(0) ?? null

export const plain = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

export type Sort = 'todo' | 'asc' | 'desc'

export const ALL = 'all'

export function usePaymentRoute<T extends string>(tabs: readonly T[]) {
  const { campaignId } = useParams()
  const [search, setSearch] = useSearchParams()
  const raw = search.get('tab') as T | null
  const tab: T = raw && tabs.includes(raw) ? raw : tabs[0]
  const all = campaignId === ALL
  return {
    /** Sem campanha no endereço: mostra a lista. */
    inList: !campaignId,
    all,
    campaignId: campaignId && !all ? campaignId : null,
    tab,
    setTab: (t: T) => setSearch(t === tabs[0] ? {} : { tab: t }, { replace: true }),
    inCampaign: (id: string) => all || id === campaignId,
    /** Endereços antigos (?campaign= e ?tab= na lista) abrem a campanha certa. */
    legacy: (base: string) => {
      const c = search.get('campaign')
      const t = search.get('tab')
      return !campaignId && (c || t) ? `${base}/${c || ALL}${t ? `?tab=${t}` : ''}` : null
    },
  }
}

export const URGENCY: Tone[] = ['red', 'amber', 'blue', 'teal', 'neutral', 'navy', 'green']

export const urgency = (r: PayCampaignRow) => Math.min(...r.todo.map((t) => URGENCY.indexOf(t.tone)), URGENCY.length)

export function TodoBadges({ todo }: { todo: Todo[] }) {
  if (!todo.length) return <span className="text-[13px] text-muted">Nada pendente</span>
  return (
    <span className="flex flex-wrap gap-1.5">
      {todo.map((t) => (
        <Badge key={t.label} tone={t.tone}>
          {t.label}
        </Badge>
      ))}
    </span>
  )
}

export function PaymentCampaignList({
  rows,
  base,
  empty,
  openLabel = 'Em aberto',
  mobile,
}: {
  rows: PayCampaignRow[]
  base: string
  empty: ReactNode
  openLabel?: string
  mobile?: boolean
}) {
  // Uma só lista: o estado (Em curso ou Concluída) está em cada linha. Concluída mostra o que já foi recebido (ou pago).
  const settledLabel = openLabel === 'Por receber' ? 'Recebido' : 'Pago'
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [chosen, setChosen] = useState<Sort | null>(null)
  const when = useDateFilter()
  const [state, setState] = useParamState<'OPEN' | 'DONE'>('estado')
  const sort: Sort = chosen ?? 'todo'
  const term = plain(q.trim())
  const matches = (r: PayCampaignRow) => !term || plain(`${r.title} ${r.sub ?? ''}`).includes(term)
  // Pela data: as que não têm data ficam no fim, nos dois sentidos.
  const byDate = (a: PayCampaignRow, b: PayCampaignRow) =>
    (a.date ? 0 : 1) - (b.date ? 0 : 1) || (sort === 'asc' ? 1 : -1) * (a.date ?? '').localeCompare(b.date ?? '')
  // Por fazer: as em curso primeiro (as mais urgentes no topo), depois as concluídas, a mais recente primeiro.
  const byTodo = (a: PayCampaignRow, b: PayCampaignRow) =>
    Number(a.done) - Number(b.done) || (a.done ? (b.date ?? '').localeCompare(a.date ?? '') : urgency(a) - urgency(b))
  const order = (a: PayCampaignRow, b: PayCampaignRow) => (sort === 'todo' ? byTodo(a, b) : byDate(a, b)) || a.title.localeCompare(b.title)
  // Filtro de data: a próxima data (em curso) ou a data em que ficou concluída. Estado: pendentes ou concluídas.
  const inState = (r: PayCampaignRow) => !state || (state === 'DONE') === r.done
  const list = rows.filter((r) => matches(r) && when.match(r.date) && inState(r)).sort(order)
  const filtered = !!term || when.active || !!state
  const clearAll = () => {
    setQ('')
    when.clear()
    setState('')
  }
  const nextSort = () => setChosen(sort === 'asc' ? 'desc' : 'asc')
  const SortIcon = sort === 'asc' ? ArrowUp : sort === 'desc' ? ArrowDown : ArrowUpDown
  const sortTitle =
    sort === 'todo'
      ? 'Em curso primeiro: clique para ordenar pela data'
      : sort === 'asc'
        ? 'Da mais antiga para a mais recente'
        : 'Da mais recente para a mais antiga'
  const status = (r: PayCampaignRow) => (r.done ? <Badge tone="green">Concluída</Badge> : <Badge tone="blue">Em curso</Badge>)
  const amount = (r: PayCampaignRow) => (r.done ? (r.settled ?? 0) : r.open)
  const amountLabel = (r: PayCampaignRow) => (r.done ? settledLabel : openLabel)
  const dateLabel = (r: PayCampaignRow) => (r.done ? 'Concluída em' : 'Próxima data')
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Pesquisar campanha" />
        <FilterSelect
          label="Estado"
          all="Todos os estados"
          value={state}
          onChange={setState}
          options={[
            { value: 'OPEN', label: 'Pendentes (em curso)', count: rows.filter((r) => matches(r) && when.match(r.date) && !r.done).length },
            { value: 'DONE', label: 'Concluídas', count: rows.filter((r) => matches(r) && when.match(r.date) && r.done).length },
          ]}
        />
        <DateFilter f={when} dates={rows.map((r) => r.date)} />
        <ClearFilters show={filtered} onClear={clearAll} />
        <Button size="sm" variant="secondary" icon={<SortIcon className="size-3.5" />} title={sortTitle} onClick={nextSort}>
          {sort === 'todo' ? 'Ordenar pela data' : sort === 'asc' ? 'Data: mais antiga primeiro' : 'Data: mais recente primeiro'}
        </Button>
        {sort !== 'todo' && (
          <button type="button" className="text-[12px] font-semibold text-electric hover:text-royal" onClick={() => setChosen('todo')}>
            Em curso primeiro
          </button>
        )}
      </div>
      {!list.length ? (
        <Card>
          <Empty
            title={filtered ? 'Nenhuma campanha encontrada' : 'Ainda nenhuma campanha'}
            icon={<Megaphone className="size-5" />}
            action={
              filtered ? (
                <Button size="sm" variant="secondary" onClick={clearAll}>
                  Limpar filtros
                </Button>
              ) : undefined
            }
          >
            {filtered ? 'Experimente outra pesquisa, outro estado ou outra data.' : empty}
          </Empty>
        </Card>
      ) : mobile ? (
        <div className="grid gap-3">
          {list.map((r) => (
            <Link key={r.id} to={`${base}/${r.id}`}>
              <Card className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-[14px] font-semibold text-navy">{r.title}</p>
                  {r.sub && <p className="text-[12px] text-muted">{r.sub}</p>}
                  <span className="flex flex-wrap gap-1.5">
                    {status(r)}
                    {!r.done &&
                      r.todo.map((t) => (
                        <Badge key={t.label} tone={t.tone}>
                          {t.label}
                        </Badge>
                      ))}
                  </span>
                  {r.date && (
                    <p className="text-[12px] text-graphite">
                      {dateLabel(r)}: <span className="font-semibold text-navy">{date(r.date)}</span>
                    </p>
                  )}
                  {amount(r) > 0 && (
                    <p className="text-[12px] text-graphite">
                      {amountLabel(r)}: <span className="tabular font-semibold text-navy">{money(amount(r))}</span>
                    </p>
                  )}
                </div>
                <ChevronRight className="size-5 shrink-0 text-muted" />
              </Card>
            </Link>
          ))}
        </div>
      ) : (
        <Card>
          <Table>
            <thead>
              <tr>
                <Th>Campanha</Th>
                <Th>Estado</Th>
                <Th>Por fazer</Th>
                <Th>
                  <button
                    type="button"
                    onClick={nextSort}
                    title={sortTitle}
                    className={cn('inline-flex items-center gap-1 uppercase', sort !== 'todo' && 'text-electric')}
                  >
                    Data <SortIcon className="size-3" />
                  </button>
                </Th>
                <Th className="text-right">Valor</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-surface" onClick={() => navigate(`${base}/${r.id}`)}>
                  <Td>
                    <Link to={`${base}/${r.id}`} className="font-semibold text-navy hover:text-electric" onClick={(e) => e.stopPropagation()}>
                      {r.title}
                    </Link>
                    {r.sub && <span className="block text-[12px] text-muted">{r.sub}</span>}
                  </Td>
                  <Td>{status(r)}</Td>
                  <Td>{r.done ? <span className="text-[13px] text-muted">—</span> : <TodoBadges todo={r.todo} />}</Td>
                  <Td className="text-[13px] whitespace-nowrap">
                    {r.date ? (
                      <>
                        {date(r.date)}
                        <span className="block text-[11px] text-muted">{dateLabel(r)}</span>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </Td>
                  <Td className="tabular text-right font-semibold">
                    {amount(r) > 0 ? (
                      <>
                        {money(amount(r))}
                        <span className="block text-[11px] font-normal text-muted">{amountLabel(r)}</span>
                      </>
                    ) : (
                      <span className="font-normal text-muted">—</span>
                    )}
                  </Td>
                  <Td className="w-8 text-right">
                    <ChevronRight className="inline size-4 text-muted" />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </>
  )
}

export function AllCampaignsButton({ base }: { base: string }) {
  return (
    <Link to={`${base}/${ALL}`}>
      <Button size="sm" variant="secondary" icon={<Layers className="size-3.5" />}>
        Ver todas juntas
      </Button>
    </Link>
  )
}

export function PaymentCampaignHeader({
  base,
  area,
  title,
  sub,
  done,
  doneText,
  all,
  actions,
}: {
  base: string
  area: string
  title?: string
  sub?: string
  done?: boolean
  doneText: string
  all?: boolean
  actions?: ReactNode
}) {
  return (
    <>
      <PageHeader
        back={base}
        title={all ? 'Todas as campanhas' : (title ?? 'Campanha')}
        subtitle={[area, all ? null : sub].filter(Boolean).join(' · ')}
        actions={
          <>
            {actions}
            {!all && (done ? <Badge tone="green">Concluído</Badge> : <Badge tone="blue">Em curso</Badge>)}
          </>
        }
      />
      {done && !all && (
        <Notice tone="green" icon={<CircleCheck className="size-4" />} title="Concluído" className="mb-4">
          {doneText}
        </Notice>
      )}
    </>
  )
}

export function CampaignCell({ title, detail, all }: { title: string; detail?: string; all: boolean }) {
  return (
    <Td className="text-[13px]">
      {all ? title : detail}
      {all && detail && <span className="block text-[12px] text-muted">{detail}</span>}
    </Td>
  )
}

export const sumOpen = (list: { amount: number }[]) => Math.round(list.reduce((s, r) => s + r.amount, 0) * 100) / 100

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
