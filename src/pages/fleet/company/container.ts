import { endpoints, qk } from '@/shared/api/endpoints'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'

/** Estado e ações de PayoutTrackingCard. */
export function usePayoutTrackingCard() {
  const company = useQuery({ queryKey: qk.myOrg, queryFn: endpoints.myOrg })
  const save = useAction((payoutTracking: boolean) => endpoints.updateMyOrg({ payoutTracking }), {
    success: (o) => (o.payoutTracking ? 'Repasses ativos: o menu já aparece' : 'Repasses desligados'),
    invalidate: [qk.myOrg],
  })
  return { company, save }
}
