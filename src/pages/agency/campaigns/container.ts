import { endpoints, qk } from '@/shared/api/endpoints'
import type { CampaignStatus, CampaignSummary } from '@/shared/api/types'
import { campaignName } from '@/shared/lib/format'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router'

export const GROUPS = {
  // Os mesmos nomes do estado em cada linha. Abertas: com inscrições. Ativas: com os carros na rua.
  open: { label: 'Abertas', statuses: ['PUBLISHED', 'OPEN', 'FILLED'] },
  running: { label: 'Ativas', statuses: ['ACTIVE', 'INSTALLING', 'REMOVING'] },
  ended: { label: 'Concluídas', statuses: ['COMPLETED', 'CANCELLED'] },
  draft: { label: 'Rascunhos', statuses: ['DRAFT'] },
} satisfies Record<string, { label: string; statuses: CampaignStatus[] }>

export type Group = keyof typeof GROUPS

export const GROUP_ORDER = Object.keys(GROUPS) as Group[]

export const groupOf = (c: CampaignSummary) => GROUP_ORDER.find((g) => (GROUPS[g].statuses as CampaignStatus[]).includes(c.status)) ?? 'ended'

export const plain = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Estado e ações de CampaignsPage. */
export function useCampaignsPage() {
  const page = useQuery({ queryKey: qk.agencyCampaigns, queryFn: () => endpoints.agencyCampaigns() })
  const { isLoading, error } = page
  const data = page.data?.content ?? []
  const overview = useQuery({ queryKey: ['agency-overview'], queryFn: endpoints.agencyOverview })
  const [search, setSearch] = useSearchParams()
  const [q, setQ] = useState('')
  const raw = search.get('estado') as Group | null
  const group: Group | 'all' = raw && raw in GROUPS ? raw : 'all'
  const term = plain(q.trim())
  const found = data.filter((c) => !term || plain(campaignName(c)).includes(term))
  const list = found
    .filter((c) => group === 'all' || groupOf(c) === group)
    .sort((a, b) => GROUP_ORDER.indexOf(groupOf(a)) - GROUP_ORDER.indexOf(groupOf(b)) || b.startsOn.localeCompare(a.startsOn))
  const active = data.filter((c) => groupOf(c) === 'running').length
  return { data, isLoading, error, overview, setSearch, q, setQ, group, found, list, active }
}
