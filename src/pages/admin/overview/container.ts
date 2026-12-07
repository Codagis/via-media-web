import { endpoints, qk } from '@/shared/api/endpoints'
import type { AdminOverview, FinanceInsights, FunnelType, OrgType } from '@/shared/api/types'
import { money } from '@/shared/lib/format'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export type CanOpen = (to: string) => boolean

export const SERIES = {
  brands: { label: 'Pago pelas marcas', color: '#0876f3' },
  participants: { label: 'Recebido pelos participantes', color: '#0d9488' },
} as const

export const ACCOUNT_LABEL: Record<OrgType, string> = {
  AGENCY: 'Agências',
  ADVERTISER: 'Marcas',
  FLEET: 'Frotas',
  INDEPENDENT: 'Independentes',
  INSTALLER_COMPANY: 'Instaladores',
  PLATFORM: 'Via Media',
}

export const STAGES: { label: string; statuses: string[] }[] = [
  { label: 'Rascunho', statuses: ['DRAFT'] },
  { label: 'Abertas', statuses: ['PUBLISHED', 'OPEN', 'FILLED'] },
  { label: 'Em instalação', statuses: ['INSTALLING'] },
  { label: 'Ativas', statuses: ['ACTIVE'] },
  { label: 'Em remoção', statuses: ['REMOVING'] },
  { label: 'Concluídas', statuses: ['COMPLETED'] },
]

export function niceMax(v: number) {
  if (v <= 0) return 100
  const p = 10 ** Math.floor(Math.log10(v))
  const n = [1, 2, 2.5, 5, 10].find((k) => k * p >= v)!
  return n * p
}

export const monthShort = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString('pt-PT', { month: 'short' }).replace('.', '')

export const monthLong = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })

export const MONTH_SHORT = (m: string) => `${new Date(`${m}-01T12:00:00Z`).toLocaleDateString('pt-PT', { month: 'short' }).replace('.', '')} ${m.slice(2, 4)}`

export const FUNNEL_TABS: { id: FunnelType | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'Todas' },
  { id: 'FLEET', label: 'Frotas' },
  { id: 'INDEPENDENT', label: 'Independentes' },
  { id: 'AGENCY', label: 'Agências e marcas' },
]

/** Estado e ações de AdminDashboard. */
export function useAdminDashboard() {
  const { data: o, isLoading } = useQuery({ queryKey: [...qk.admin, 'overview'], queryFn: endpoints.overview, refetchInterval: 60_000 })
  return { o, isLoading }
}

/** Estado e ações de FlowChart. */
export function useFlowChart({ rows }: Pick<{ rows: AdminOverview['monthly'] }, 'rows'>) {
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const keys = ['brands', 'participants'] as const
  const max = niceMax(Math.max(...rows.flatMap((r) => keys.map((k) => r[k]))))
  const empty = rows.every((r) => !r.brands && !r.participants)
  const W = 640
  const H = 220
  const pad = { l: 56, r: 8, t: 12, b: 28 }
  const iw = W - pad.l - pad.r
  const ih = H - pad.t - pad.b
  const slot = iw / rows.length
  const bw = Math.min(26, (slot - 20) / 2)
  const y = (v: number) => pad.t + ih - (v / max) * ih
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max)
  const bar = (x: number, v: number) => {
    const top = y(v)
    const h = pad.t + ih - top
    if (h <= 0) return ''
    const r = Math.min(4, h, bw / 2)
    return `M${x},${pad.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${pad.t + ih} Z`
  }
  return { hover, setHover, table, setTable, keys, empty, W, H, pad, ih, slot, bw, y, ticks, bar }
}

/** Estado e ações de Campaigns. */
export function useCampaigns({ byStatus }: Pick<{ byStatus: Record<string, number> }, 'byStatus'>) {
  const rows = STAGES.map((s) => ({ ...s, n: s.statuses.reduce((sum, st) => sum + (byStatus[st] ?? 0), 0) }))
  const cancelled = byStatus.CANCELLED ?? 0
  const max = Math.max(1, ...rows.map((r) => r.n))
  const total = rows.reduce((s, r) => s + r.n, 0) + cancelled
  return { rows, cancelled, max, total }
}

/** Estado e ações de Accounts. */
export function useAccounts({ rows }: Pick<{ rows: AdminOverview['accounts']; pending: number; canOpen: CanOpen }, 'rows'>) {
  const total = rows.reduce((s, r) => s + r.count, 0)
  return { total }
}

/** Estado e ações de ToReceive. */
export function useToReceive({ o }: Pick<{ o: AdminOverview }, 'o'>) {
  const list = o.toReceiveByCampaign.slice(0, 5)
  return { list }
}

/** Estado e ações de FinanceCard. */
export function useFinanceCard({ f }: Pick<{ f: FinanceInsights }, 'f'>) {
  const rows = [...f.monthly].reverse()
  const tiles: [string, string, string][] = [
    ['Receita contratada', money(f.contracted, 0), `média de ${money(f.avgFee, 0)} por campanha`],
    ['Receita já recebida', money(f.earned, 0), `${money(f.toEarn, 0)} ainda por receber`],
    ['Entrou / saiu', `${money(f.totalIn, 0)} / ${money(f.totalOut, 0)}`, 'das agências / para os participantes'],
    ['Margem', f.margin == null ? '—' : `${f.margin.toLocaleString('pt-PT')} %`, 'receita ÷ tudo o que entrou'],
  ]
  return { rows, tiles }
}

/** Estado e ações de FunnelCard. */
export function useFunnelCard({ funnel }: Pick<{ funnel: AdminOverview['funnel'] }, 'funnel'>) {
  const [type, setType] = useState<FunnelType | 'ALL'>('ALL')
  const f = funnel[type]
  const top = f.stages[0]?.count || 1
  return { type, setType, f, top }
}
