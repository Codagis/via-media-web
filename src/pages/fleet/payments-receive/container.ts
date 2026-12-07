import { usePaymentRoute } from '@/components/common/paymentCampaigns'
import { useReceiveData } from '@/components/common/payments'

export const RECEIVE_TABS = ['open', 'received'] as const

/** Estado e ações de ReceivePage. */
export function useReceivePage() {
  const route = usePaymentRoute(RECEIVE_TABS)
  const data = useReceiveData()
  return { route, data }
}
