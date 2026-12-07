import { useSearch, useTabParam } from '@/components/common/listTools'
import { useIndependent, useMonthly } from '@/components/driver/area'
import { endpoints, qk } from '@/shared/api/endpoints'
import { useQuery } from '@tanstack/react-query'

/** Estado e ações de DriverCampaigns. */
export function useDriverCampaigns() {
  const independent = useIndependent()
  const monthly = useMonthly()
  const campaigns = useQuery({ queryKey: qk.campaigns, queryFn: endpoints.campaigns })
  const cvs = useQuery({ queryKey: qk.cvs, queryFn: () => endpoints.campaignVehicles() })
  const search = useSearch()
  const [tab, setTab] = useTabParam(['mine', 'open'] as const)
  return { independent, monthly, campaigns, cvs, search, tab, setTab }
}
