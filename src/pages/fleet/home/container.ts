import { endpoints, qk } from '@/shared/api/endpoints'
import { useQuery } from '@tanstack/react-query'

export const ATTENTION = ['AWAITING_CONFIRMATION', 'CONFIRMED', 'FINAL_CONFIRMED']

/** Estado e ações de FleetHome. */
export function useFleetHome() {
  const vehicles = useQuery({ queryKey: qk.vehicles, queryFn: endpoints.vehicles })
  const cvs = useQuery({ queryKey: qk.cvs, queryFn: () => endpoints.campaignVehicles() })
  const campaigns = useQuery({ queryKey: qk.campaigns, queryFn: endpoints.campaigns })
  const offers = useQuery({ queryKey: qk.offers, queryFn: () => endpoints.offers() })
  const elig = useQuery({ queryKey: qk.eligibility, queryFn: endpoints.payoutEligibility })
  return { vehicles, cvs, campaigns, offers, elig }
}
