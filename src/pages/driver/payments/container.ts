import { usePaymentRoute } from '@/components/common/paymentCampaigns'
import { useReceiveData } from '@/components/common/payments'
import { endpoints, qk } from '@/shared/api/endpoints'
import { useQuery } from '@tanstack/react-query'

export const PAY = '/driver/payments'

export const RECEIVE_TABS = ['open', 'received'] as const

export const monthLabel = (month: string) => new Date(`${month}-01T12:00:00Z`).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })

/** Estado e ações de DriverPayments. */
export function useDriverPayments() {
  const route = usePaymentRoute(RECEIVE_TABS)
  const data = useReceiveData()
  const fleets = useQuery({ queryKey: qk.myFleetRepasses, queryFn: endpoints.myFleetRepasses })
  return { route, data, fleets }
}
