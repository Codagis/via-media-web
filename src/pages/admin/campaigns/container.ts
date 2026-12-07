import { useSearch } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CampaignFinanceRow, CampaignStatus } from '@/shared/api/types'
import { CAMPAIGN_STATUS } from '@/shared/lib/format'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export type Payer = 'VIA_MEDIA' | 'AGENCY' | 'BRAND'

export const PAYER: Record<Payer, string> = { VIA_MEDIA: 'A Via Media', AGENCY: 'A agência', BRAND: 'A marca' }

export const payerOf = (r: CampaignFinanceRow): Payer => (r.paymentBy === 'VIA_MEDIA' ? 'VIA_MEDIA' : r.agencyIsBrand ? 'BRAND' : 'AGENCY')

/** Estado e ações de CampaignValues. */
export function useCampaignValues() {
  const { data = [], isLoading } = useQuery({ queryKey: [...qk.finance, 'campaigns'], queryFn: endpoints.campaignFinance })
  const open = data.flatMap((r) => (r.receivable && r.receivable.status !== 'PAID' ? [r.receivable] : []))
  const overdue = open.filter((r) => r.status === 'OVERDUE')
  const search = useSearch()
  const [payer, setPayer] = useState<Payer | ''>('')
  const [state, setState] = useState<CampaignStatus | ''>('')
  const found = data.filter((r) => search.match(r.title, r.agencyName))
  const rows = found.filter((r) => (!payer || payerOf(r) === payer) && (!state || r.status === state))
  const order = Object.keys(CAMPAIGN_STATUS)
  const states = [...new Set(data.map((r) => r.status))].sort((a, b) => order.indexOf(a) - order.indexOf(b))
  return { isLoading, open, overdue, search, payer, setPayer, state, setState, found, rows, states }
}
