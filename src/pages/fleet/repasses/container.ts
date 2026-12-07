import { endpoints, qk } from '@/shared/api/endpoints'
import { useQuery } from '@tanstack/react-query'

/** Estado e ações de RepassesPage. */
export function useRepassesPage() {
  const company = useQuery({ queryKey: qk.myOrg, queryFn: endpoints.myOrg })
  const list = useQuery({ queryKey: qk.fleetRepasses, queryFn: endpoints.fleetRepasses })
  return { company, list }
}
