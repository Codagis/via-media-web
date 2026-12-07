import { useIndependent, useMonthly } from '@/components/driver/area'
import { endpoints, qk } from '@/shared/api/endpoints'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'

/** Estado e ações de DriverCampaign. */
export function useDriverCampaign() {
  const { id = '' } = useParams()
  const independent = useIndependent()
  const monthly = useMonthly()
  const campaign = useQuery({ queryKey: qk.campaign(id), queryFn: () => endpoints.campaign(id) })
  const cvs = useQuery({ queryKey: [...qk.cvs, id], queryFn: () => endpoints.campaignVehicles(id) })
  return { independent, monthly, campaign, cvs }
}
