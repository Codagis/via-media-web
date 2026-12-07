import { useSearch } from '@/components/common/listTools'
import { usePaymentRoute } from '@/components/common/paymentCampaigns'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { DriverPayment } from '@/shared/api/types'
import { money } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useParams } from 'react-router'

export const monthName = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })

export const PAYEE_KIND = { OWN_CAR: 'Carro próprio', INDEPENDENT: 'Independente associado' } as const

export const REPASSE_TABS = ['topay', 'paid'] as const

/** Estado e ações de RepasseCampaignPage. */
export function useRepasseCampaignPage() {
  const { campaignId: id = '' } = useParams()
  const route = usePaymentRoute(REPASSE_TABS)
  const data = useQuery({ queryKey: ['campaign-driver-payouts', id], queryFn: () => endpoints.campaignDriverPayouts(id) })
  const [rate, setRate] = useState<string | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [confirming, setConfirming] = useState<DriverPayment[]>([])
  const search = useSearch()
  const parsed = rate === null || rate.trim() === '' ? null : Number(rate.replace(',', '.'))
  const save = useAction(() => endpoints.setCampaignDriverRate(id, parsed ?? 0), {
    success: (r) => `${money(r.rate)} por mês para todos os motoristas desta campanha`,
    invalidate: [['campaign-driver-payouts', id], qk.fleetRepasses, qk.driverPayments],
    onSuccess: () => setRate(null),
  })
  return { route, data, rate, setRate, picked, setPicked, confirming, setConfirming, search, parsed, save }
}

/** Estado e ações de RepasseConfirm. */
export function useRepasseConfirm({
  items,
  onClose,
  onDone,
}: Pick<{ items: DriverPayment[]; onClose: () => void; onDone: (keys: string[]) => void }, 'items' | 'onClose' | 'onDone'>) {
  const mark = useAction((keys: string[]) => endpoints.markDriverPayments(keys), {
    success: (r) => (r.count === 1 ? 'Repasse registado como pago' : `${r.count} repasses registados como pagos`),
    invalidate: [qk.driverPayments, qk.fleetRepasses, ['campaign-driver-payouts']],
    onSuccess: (_r, keys) => {
      onDone(keys)
      onClose()
    },
  })
  const one = items.length === 1 ? items[0] : null
  const total = Math.round(items.reduce((s, x) => s + (x.amount ?? 0), 0) * 100) / 100
  return { mark, one, total }
}
