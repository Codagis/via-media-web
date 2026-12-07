import { useSearch } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import { acceptsParticipants, campaignName } from '@/shared/lib/format'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

/** Estado e ações de FleetCampaigns. */
export function useFleetCampaigns() {
  const [tab, setTab] = useState<'available' | 'mine'>('available')
  const campaigns = useQuery({ queryKey: qk.campaigns, queryFn: endpoints.campaigns })
  const cvs = useQuery({ queryKey: qk.cvs, queryFn: () => endpoints.campaignVehicles() })
  const offers = useQuery({ queryKey: qk.offers, queryFn: () => endpoints.offers() })
  const mineIds = new Set([...(cvs.data ?? []).map((c) => c.campaignId), ...(offers.data ?? []).filter((o) => o.status !== 'PLEDGED').map((o) => o.campaignId)])
  const search = useSearch()
  const inTab = (campaigns.data ?? []).filter((c) => (tab === 'mine' ? mineIds.has(c.id) : acceptsParticipants(c) && !mineIds.has(c.id)))
  const list = inTab.filter((c) => search.match(campaignName(c), c.targetZone))
  return { tab, setTab, campaigns, cvs, mineIds, search, inTab, list }
}
