import { endpoints, qk } from '@/shared/api/endpoints'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'

/** Estado e ações de FleetArea. */
export function useFleetArea() {
  const company = useQuery({ queryKey: qk.myOrg, queryFn: endpoints.myOrg })
  return { company }
}

/** Estado e ações de OldRepasse. */
export function useOldRepasse() {
  const { id = '' } = useParams()
  return { id }
}
