import type { AdminOverview, FinanceInsights } from '@/shared/api/types'
import { date, dateTime, money, RECEIVABLE_STATUS } from '@/shared/lib/format'
import { Card, CardHeader, cn, Loading, PageHeader, StatusBadge } from '@/shared/ui/kit'
import {
  ArrowRight,
  Banknote,
  Building2,
  CarFront,
  CircleAlert,
  CircleCheck,
  Clock,
  Coins,
  FileSearch,
  Filter,
  HandCoins,
  Landmark,
  Megaphone,
  MessageSquareWarning,
  PiggyBank,
  ScrollText,
  TriangleAlert,
  UserCheck,
} from 'lucide-react'
import { type ReactNode } from 'react'
import { Link } from 'react-router'
import {
  ACCOUNT_LABEL,
  FUNNEL_TABS,
  MONTH_SHORT,
  monthLong,
  monthShort,
  SERIES,
  useAccounts,
  useAdminDashboard,
  useCampaigns,
  useFinanceCard,
  useFlowChart,
  useFunnelCard,
  useToReceive,
  type CanOpen,
} from './container'
import './style.css'

export default function AdminDashboard({ canOpen }: { canOpen: CanOpen }) {
  const { o, isLoading } = useAdminDashboard()
  if (isLoading || !o) return <Loading />
  const fin = canOpen('/admin/payments')
  const today = new Date().toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <>
      <PageHeader
        title="Painel de administração"
        subtitle={<span className="first-letter:uppercase">{today} · o estado da plataforma, o que está por tratar e o dinheiro que circula.</span>}
        actions={
          canOpen('/admin/audit') ? (
            <Link
              to="/admin/audit"
              className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-line bg-white px-4 text-sm font-semibold text-navy hover:border-electric/40 hover:bg-electric-50"
            >
              <ScrollText className="size-4" /> Auditoria
            </Link>
          ) : undefined
        }
      />

      {o.alerts.length > 0 && (
        <div className="mb-5 space-y-2">
          {o.alerts.map((a, i) => (
            <div
              key={i}
              role="alert"
              className={cn(
                'flex items-center gap-2.5 rounded-[12px] border px-4 py-2.5 text-[13px] font-medium',
                a.level === 'error'
                  ? 'border-bad/25 bg-bad-50 text-bad'
                  : a.level === 'warn'
                    ? 'border-warn/25 bg-warn-50 text-warn'
                    : 'border-electric/20 bg-electric-50 text-electric',
              )}
            >
              {a.level === 'error' ? <CircleAlert className="size-4 shrink-0" /> : <TriangleAlert className="size-4 shrink-0" />}
              {a.message}
            </div>
          ))}
        </div>
      )}

      {/* Os números do topo: dinheiro (finanças) e operação. */}
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {fin ? (
          <>
            <Kpi icon={<Coins />} label="Receita da Via Media" value={money(o.kpis.platformFee, 0)} sub="taxas de serviço das campanhas lançadas" accent />
            <Kpi
              icon={<Landmark />}
              label="Recebido das agências"
              value={money(o.kpis.received, 0)}
              sub={
                <>
                  {money(o.toReceive, 0)} por receber
                  {o.kpis.overdue > 0 && <span className="font-semibold text-bad"> · {o.kpis.overdue} em atraso</span>}
                </>
              }
              to="/admin/payments/receive"
            />
            <Kpi
              icon={<HandCoins />}
              label="Pago aos participantes"
              value={money(o.kpis.paidOut, 0)}
              sub={`${money(o.kpis.toPay, 0)} por pagar`}
              to="/admin/payments/pay"
            />
          </>
        ) : (
          <>
            <Kpi icon={<UserCheck />} label="Contas para validar" value={o.pendingAccounts} sub="à espera da Via Media" to="/admin/accounts" />
            <Kpi icon={<FileSearch />} label="Documentos em revisão" value={o.pendingDocuments} sub="da verificação automática" to="/admin/documents" />
            <Kpi
              icon={<MessageSquareWarning />}
              label="Incidentes abertos"
              value={o.openIncidents}
              sub={`${o.pendingWithdrawals} desistências por analisar`}
              to="/admin/problems?tab=i"
            />
          </>
        )}
        <Kpi
          icon={<CarFront />}
          label="Veículos na rua"
          value={o.kpis.vehiclesOnRoad}
          sub={`${o.kpis.activeCampaigns} ${o.kpis.activeCampaigns === 1 ? 'campanha ativa' : 'campanhas ativas'}`}
          to={canOpen('/admin/operation') ? '/admin/operation' : undefined}
        />
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Dinheiro na plataforma"
            subtitle="Por mês, nos últimos 6 meses: o que as marcas pagaram às agências e o que os participantes receberam."
            icon={<Banknote className="size-4" />}
          />
          <FlowChart rows={o.monthly} />
        </Card>
        <ToDo o={o} canOpen={canOpen} />
      </div>

      {fin && o.finance && <FinanceCard f={o.finance} />}
      <FunnelCard funnel={o.funnel} />

      <div className="mb-5 grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <Campaigns byStatus={o.campaignsByStatus} />
        <Accounts rows={o.accounts} pending={o.pendingAccounts} canOpen={canOpen} />
        {fin ? <ToReceive o={o} /> : <Recent rows={o.recent} canOpen={canOpen} />}
      </div>
      {fin && <Recent rows={o.recent} canOpen={canOpen} wide />}
    </>
  )
}

function Kpi({ icon, label, value, sub, to, accent }: { icon: ReactNode; label: string; value: ReactNode; sub?: ReactNode; to?: string; accent?: boolean }) {
  const body = (
    <div
      className={cn(
        'h-full rounded-[16px] border p-4 transition-colors',
        accent ? 'border-navy bg-navy text-white' : 'border-line bg-white',
        to && !accent && 'hover:border-electric/40',
      )}
    >
      <div className="flex items-center gap-2">
        <span
          className={cn('grid size-8 place-items-center rounded-lg [&>svg]:size-4', accent ? 'bg-white/10 text-turquoise' : 'bg-electric-50 text-electric')}
        >
          {icon}
        </span>
        <span className={cn('text-[11px] font-semibold tracking-wide uppercase sm:text-[12px]', accent ? 'text-white/70' : 'text-muted')}>{label}</span>
        {to && <ArrowRight className={cn('ml-auto size-4', accent ? 'text-white/50' : 'text-muted')} />}
      </div>
      <div className={cn('tabular mt-3 text-[22px] leading-none font-bold sm:text-[28px]', accent ? 'text-white' : 'text-navy')}>{value}</div>
      {sub && <div className={cn('mt-2 text-[12px]', accent ? 'text-white/70' : 'text-muted')}>{sub}</div>}
    </div>
  )
  return to ? (
    <Link to={to} className="block">
      {body}
    </Link>
  ) : (
    body
  )
}

function FlowChart({ rows }: { rows: AdminOverview['monthly'] }) {
  const { hover, setHover, table, setTable, keys, empty, W, H, pad, ih, slot, bw, y, ticks, bar } = useFlowChart({ rows })
  // Barra com o topo arredondado (4px) e a base direita, assente no eixo.
  return (
    <div className="px-5 pt-4 pb-5">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-graphite">
        {keys.map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px]" style={{ background: SERIES[k].color }} />
            {SERIES[k].label}
          </span>
        ))}
        <button type="button" className="ml-auto text-[12px] font-semibold text-electric hover:text-royal" onClick={() => setTable((t) => !t)}>
          {table ? 'Ver gráfico' : 'Ver tabela'}
        </button>
      </div>
      {empty ? (
        <p className="py-14 text-center text-[13px] text-muted">Ainda sem pagamentos nos últimos 6 meses.</p>
      ) : table ? (
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-[11px] tracking-wide text-muted uppercase">
              <th className="py-2 font-semibold">Mês</th>
              {keys.map((k) => (
                <th key={k} className="py-2 text-right font-semibold">
                  {SERIES[k].label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.month}>
                <td className="py-2 first-letter:uppercase">{monthLong(r.month)}</td>
                {keys.map((k) => (
                  <td key={k} className="tabular py-2 text-right">
                    {money(r[k])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="block h-auto w-full"
            role="img"
            aria-label="Pagamentos por mês: pago pelas marcas e recebido pelos participantes"
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e3e8f1" strokeWidth={1} />
                <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="#64708a">
                  {money(t, 0)}
                </text>
              </g>
            ))}
            {rows.map((r, i) => {
              const x0 = pad.l + i * slot + (slot - bw * 2 - 2) / 2
              return (
                <g key={r.month}>
                  {hover === i && <rect x={pad.l + i * slot + 2} y={pad.t} width={slot - 4} height={ih} rx={6} fill="#04142d" opacity={0.04} />}
                  {keys.map((k, j) => (
                    <path key={k} d={bar(x0 + j * (bw + 2), r[k])} fill={SERIES[k].color} opacity={hover === null || hover === i ? 1 : 0.45} />
                  ))}
                  <text
                    x={pad.l + i * slot + slot / 2}
                    y={H - 8}
                    textAnchor="middle"
                    fontSize={11}
                    fill={hover === i ? '#04142d' : '#64708a'}
                    fontWeight={hover === i ? 600 : 400}
                  >
                    {monthShort(r.month)}
                  </text>
                  {/* Área de toque maior do que as barras: o mês inteiro. */}
                  <rect
                    x={pad.l + i * slot}
                    y={pad.t}
                    width={slot}
                    height={ih + pad.b}
                    fill="transparent"
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                  />
                </g>
              )
            })}
          </svg>
          {hover !== null && (
            <div
              className="pointer-events-none absolute top-2 z-10 min-w-[260px] rounded-[10px] border border-line bg-white px-3 py-2 text-[12px] shadow-lg"
              style={{ left: `${((pad.l + hover * slot + slot / 2) / W) * 100}%`, transform: `translateX(${hover > rows.length / 2 ? '-105%' : '5%'})` }}
            >
              <p className="mb-1 font-semibold text-navy first-letter:uppercase">{monthLong(rows[hover].month)}</p>
              {keys.map((k) => (
                <p key={k} className="flex items-center justify-between gap-4 text-graphite">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-[2px]" style={{ background: SERIES[k].color }} />
                    {SERIES[k].label}
                  </span>
                  <span className="tabular font-semibold text-navy">{money(rows[hover][k])}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function ToDo({ o, canOpen }: { o: AdminOverview; canOpen: CanOpen }) {
  const items = (
    [
      ['Contas para validar', o.pendingAccounts, '/admin/accounts', <UserCheck key="a" />],
      ['IBAN para conferir', o.pendingIban, '/admin/accounts', <Landmark key="b" />],
      ['Alterações de motoristas', o.pendingChanges, '/admin/accounts', <UserCheck key="c" />],
      ['Documentos em revisão', o.pendingDocuments, '/admin/documents', <FileSearch key="d" />],
      ['Carros fora da lista', o.vehicleRequests, '/admin/vehicles', <CarFront key="e" />],
      ['Recibos por conferir', o.receiptsToCheck, '/admin/payments/pay', <Banknote key="f" />],
      ['Prontos a pagar', o.readyForBatch, '/admin/payments/pay/all?tab=topay', <HandCoins key="g" />],
      ['Problemas com pagamentos', o.kpis.openProblems, '/admin/problems?tab=p', <MessageSquareWarning key="h" />],
      ['Incidentes abertos', o.openIncidents, '/admin/problems?tab=i', <TriangleAlert key="i" />],
      ['Desistências por analisar', o.pendingWithdrawals, '/admin/problems?tab=w', <Clock key="j" />],
    ] as [string, number, string, ReactNode][]
  ).filter(([, , to]) => canOpen(to))
  const pending = items.filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
  const done = items.filter(([, n]) => !n)
  const total = pending.reduce((s, [, n]) => s + n, 0)
  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Para tratar"
        subtitle={total ? `${total} ${total === 1 ? 'pedido espera' : 'pedidos esperam'} pela Via Media` : 'Tudo em dia'}
        icon={<CircleCheck className="size-4" />}
      />
      <ul className="flex-1 divide-y divide-line">
        {pending.map(([label, n, to, icon]) => (
          <li key={label}>
            <Link to={to} className="group flex items-center gap-3 px-5 py-2.5 text-[13px] hover:bg-surface">
              <span className="grid size-7 place-items-center rounded-lg bg-warn-50 text-warn [&>svg]:size-3.5">{icon}</span>
              <span className="flex-1 font-medium text-navy">{label}</span>
              <span className="tabular grid h-6 min-w-6 place-items-center rounded-full bg-navy px-2 text-[12px] font-bold text-white">{n}</span>
              <ArrowRight className="size-3.5 text-muted transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
        {!pending.length && (
          <li className="flex flex-col items-center gap-2 px-5 py-8 text-center text-[13px] text-muted">
            <CircleCheck className="size-6 text-ok" />
            Nada à espera da Via Media.
          </li>
        )}
      </ul>
      {done.length > 0 && (
        <p className="border-t border-line px-5 py-3 text-[12px] text-muted">
          <CircleCheck className="mr-1 inline size-3.5 text-ok" />
          Em dia: {done.map(([label]) => label.toLowerCase()).join(', ')}.
        </p>
      )}
    </Card>
  )
}

function Campaigns({ byStatus }: { byStatus: Record<string, number> }) {
  const { rows, cancelled, max, total } = useCampaigns({ byStatus })
  return (
    <Card>
      <CardHeader
        title="Campanhas"
        subtitle={`${total} no total${cancelled ? ` · ${cancelled} cancelada${cancelled === 1 ? '' : 's'}` : ''}`}
        icon={<Megaphone className="size-4" />}
        actions={
          <Link to="/admin/campaigns" className="text-[13px] font-semibold text-electric">
            Ver tudo
          </Link>
        }
      />
      <ul className="space-y-2.5 px-5 py-4">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[110px_1fr_28px] items-center gap-3 text-[13px]">
            <span className="text-graphite">{r.label}</span>
            <span className="h-2 overflow-hidden rounded-full bg-navy/[0.06]">
              <span className="block h-full rounded-full bg-electric" style={{ width: `${(r.n / max) * 100}%` }} />
            </span>
            <span className="tabular text-right font-semibold text-navy">{r.n}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Accounts({ rows, pending, canOpen }: { rows: AdminOverview['accounts']; pending: number; canOpen: CanOpen }) {
  const { total } = useAccounts({ rows })
  return (
    <Card>
      <CardHeader
        title="Contas na plataforma"
        subtitle={`${total} ativas${pending ? ` · ${pending} à espera de validação` : ''}`}
        icon={<Building2 className="size-4" />}
        actions={
          canOpen('/admin/users') ? (
            <Link to="/admin/users" className="text-[13px] font-semibold text-electric">
              Ver tudo
            </Link>
          ) : undefined
        }
      />
      <ul className="grid grid-cols-2 gap-px bg-line">
        {rows.map((r) => (
          <li key={r.type} className="bg-white px-5 py-3">
            <p className="tabular text-[22px] leading-none font-bold text-navy">{r.count}</p>
            <p className="mt-1 text-[12px] text-muted">{ACCOUNT_LABEL[r.type]}</p>
          </li>
        ))}
        {rows.length % 2 === 1 && <li className="bg-white" />}
      </ul>
    </Card>
  )
}

function ToReceive({ o }: { o: AdminOverview }) {
  const { list } = useToReceive({ o })
  return (
    <Card>
      <CardHeader
        title="Próximos recebimentos"
        subtitle={`${money(o.toReceive)} por receber das agências`}
        icon={<Landmark className="size-4" />}
        actions={
          <Link to="/admin/payments/receive" className="text-[13px] font-semibold text-electric">
            Ver tudo
          </Link>
        }
      />
      <ul className="divide-y divide-line">
        {list.map((r, i) => (
          <li key={i} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[13px]">
            <span className="min-w-0">
              <span className="block truncate font-semibold text-navy">{r.title.split(' — ').pop()}</span>
              <span className="text-[12px] text-muted">até {date(r.dueOn)}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="tabular block font-semibold">{money(r.amount)}</span>
              <StatusBadge map={RECEIVABLE_STATUS} value={r.status} />
            </span>
          </li>
        ))}
        {!list.length && <li className="px-5 py-8 text-center text-[13px] text-muted">Tudo recebido.</li>}
      </ul>
    </Card>
  )
}

function Recent({ rows, canOpen, wide }: { rows: AdminOverview['recent']; canOpen: CanOpen; wide?: boolean }) {
  return (
    <Card>
      <CardHeader
        title="Atividade recente"
        subtitle="O que aconteceu há pouco: recibos, pagamentos, campanhas e operação."
        icon={<ScrollText className="size-4" />}
        actions={
          canOpen('/admin/audit') ? (
            <Link to="/admin/audit" className="text-[13px] font-semibold text-electric">
              Ver tudo
            </Link>
          ) : undefined
        }
      />
      <ul
        className={cn(
          'divide-y divide-line',
          wide && 'md:grid md:grid-cols-2 md:divide-y-0 md:[&>li]:border-b md:[&>li]:border-line md:[&>li:nth-child(odd)]:border-r',
        )}
      >
        {rows.map((e, i) => (
          <li key={i} className="flex items-start gap-3 px-5 py-2.5 text-[13px]">
            <span className="mt-0.5 w-[78px] shrink-0 rounded-md bg-surface px-1.5 py-0.5 text-center text-[11px] font-semibold text-graphite">{e.area}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-navy" title={`${e.actor} ${e.text}`}>
                <strong className="font-semibold">{e.actor}</strong> {e.text}
              </span>
              <span className="text-[12px] text-muted">{dateTime(e.at)}</span>
            </span>
          </li>
        ))}
        {!rows.length && <li className="px-5 py-8 text-center text-[13px] text-muted">Sem atividade registada.</li>}
      </ul>
    </Card>
  )
}

function FinanceCard({ f }: { f: FinanceInsights }) {
  const { rows, tiles } = useFinanceCard({ f })
  return (
    <Card className="mb-5">
      <CardHeader
        title="Finanças da Via Media"
        subtitle="A receita é a taxa de serviço; o resto do que entra é dos participantes."
        icon={<PiggyBank className="size-4" />}
        actions={
          <Link to="/admin/payments/proofs" className="text-[13px] font-semibold text-electric">
            Comprovativos
          </Link>
        }
      />
      <div className="grid grid-cols-2 gap-px border-b border-line bg-line lg:grid-cols-4">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="bg-white px-5 py-4">
            <div className="text-[12px] font-semibold tracking-wide text-muted uppercase">{label}</div>
            <div className="tabular mt-1 text-[20px] font-bold text-navy">{value}</div>
            <div className="text-[12px] text-muted">{sub}</div>
          </div>
        ))}
      </div>
      <div className="grid lg:grid-cols-2">
        <div className="overflow-x-auto border-b border-line lg:border-r lg:border-b-0">
          <table className="w-full min-w-[360px] text-[13px]">
            <thead className="text-[12px] text-muted">
              <tr>
                <th className="px-5 py-2 text-left font-semibold">Mês</th>
                <th className="px-3 py-2 text-right font-semibold">Entrou</th>
                <th className="px-3 py-2 text-right font-semibold">Saiu</th>
                <th className="px-5 py-2 text-right font-semibold">Receita</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((m) => (
                <tr key={m.month}>
                  <td className="px-5 py-2 capitalize">{MONTH_SHORT(m.month)}</td>
                  <td className="tabular px-3 py-2 text-right">{money(m.in, 0)}</td>
                  <td className="tabular px-3 py-2 text-right">{money(m.out, 0)}</td>
                  <td className="tabular px-5 py-2 text-right font-semibold text-navy">{money(m.revenue, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <p className="px-5 pt-3 text-[12px] font-semibold tracking-wide text-muted uppercase">Campanhas com mais receita</p>
          <ul className="divide-y divide-line">
            {f.byCampaign.map((c) => (
              <li key={c.title} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[13px]">
                <span className="min-w-0 truncate">{c.title}</span>
                <span className="tabular shrink-0 text-right">
                  <strong className="text-navy">{money(c.fee, 0)}</strong>
                  <span className="block text-[11px] text-muted">{money(c.earned, 0)} recebido</span>
                </span>
              </li>
            ))}
            {!f.byCampaign.length && <li className="px-5 py-6 text-center text-[13px] text-muted">Sem campanhas lançadas.</li>}
          </ul>
        </div>
      </div>
    </Card>
  )
}

function FunnelCard({ funnel }: { funnel: AdminOverview['funnel'] }) {
  const { type, setType, f, top } = useFunnelCard({ funnel })
  return (
    <Card className="mb-5">
      <CardHeader title="Registos" subtitle="Quantos começaram o registo, até onde chegaram e onde os outros pararam." icon={<Filter className="size-4" />} />
      <div className="flex flex-wrap gap-1 border-b border-line px-5 py-2">
        {FUNNEL_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setType(t.id)}
            className={cn(
              'rounded-[8px] px-3 py-1.5 text-[13px] font-semibold',
              t.id === type ? 'bg-electric text-white' : 'text-graphite hover:bg-electric-50',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="grid gap-5 p-5 lg:grid-cols-[1.4fr_1fr]">
        <ol className="space-y-2.5">
          {f.stages.map((s, i) => {
            const pct = Math.round((s.count / top) * 100)
            const prev = i ? f.stages[i - 1].count : null
            return (
              <li key={s.label}>
                <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
                  <span className="font-semibold text-navy">{s.label}</span>
                  <span className="tabular text-graphite">
                    <strong className="text-navy">{s.count}</strong> · {pct}%
                    {prev != null && prev > s.count && <span className="text-muted"> (−{prev - s.count})</span>}
                  </span>
                </div>
                <div className="h-3 rounded-full bg-surface" title={`${s.label}: ${s.count} (${pct}% de quem começou)`}>
                  <div className="h-3 rounded-full bg-electric" style={{ width: `${Math.max(pct, s.count ? 2 : 0)}%` }} />
                </div>
              </li>
            )
          })}
        </ol>
        <div>
          <p className="mb-2 text-[12px] font-semibold tracking-wide text-muted uppercase">Onde pararam</p>
          {f.stoppedAt.length ? (
            <ul className="divide-y divide-line rounded-[10px] border border-line">
              {f.stoppedAt.map((s) => (
                <li key={s.label} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                  <span>{s.label}</span>
                  <strong className="tabular text-navy">{s.count}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted">Ninguém parou a meio.</p>
          )}
        </div>
      </div>
    </Card>
  )
}
