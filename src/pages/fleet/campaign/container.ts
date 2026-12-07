import { endpoints, qk } from '@/shared/api/endpoints'
import type { Campaign } from '@/shared/api/types'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'

/** Estado e ações de FleetCampaignDetail. */
export function useFleetCampaignDetail() {
  const { id = '' } = useParams()
  const campaign = useQuery({ queryKey: qk.campaign(id), queryFn: () => endpoints.campaign(id) })
  const cvs = useQuery({ queryKey: [...qk.cvs, id], queryFn: () => endpoints.campaignVehicles(id) })
  return { campaign, cvs }
}

/** Estado e ações de CampaignRepassesLink. */
export function useCampaignRepassesLink({ c }: Pick<{ c: Campaign }, 'c'>) {
  const company = useQuery({ queryKey: qk.myOrg, queryFn: endpoints.myOrg })
  const data = useQuery({
    queryKey: ['campaign-driver-payouts', c.id],
    queryFn: () => endpoints.campaignDriverPayouts(c.id),
    enabled: !!company.data?.payoutTracking,
  })
  const d = data.data
  return { company, d }
}
