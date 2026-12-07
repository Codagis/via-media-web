import { useSearch } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import { campaignName } from '@/shared/lib/format'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const RUNNING = ['ACTIVE', 'INSTALLING', 'REMOVING']

export const ENDED = ['COMPLETED', 'CANCELLED']

/** Estado e ações de CampaignsPage. */
export function useCampaignsPage() {
  const { data = [], isLoading, error } = useQuery({ queryKey: qk.campaigns, queryFn: endpoints.campaigns })
  const payments = useQuery({ queryKey: qk.brandPayments, queryFn: endpoints.brandPayments })
  const running = data.filter((c) => RUNNING.includes(c.status)).length
  const search = useSearch()
  const [group, setGroup] = useState<'running' | 'starting' | 'ended' | ''>('')
  const groupOf = (s: string) => (RUNNING.includes(s) ? 'running' : ENDED.includes(s) ? 'ended' : 'starting')
  const found = data.filter((c) => search.match(campaignName(c), c.targetZone, c.agencyName))
  const order = ['starting', 'running', 'ended']
  const list = found
    .filter((c) => !group || groupOf(c.status) === group)
    .sort((a, b) => order.indexOf(groupOf(a.status)) - order.indexOf(groupOf(b.status)) || b.startsOn.localeCompare(a.startsOn))
  return { data, isLoading, error, payments, running, search, group, setGroup, groupOf, found, list }
}
