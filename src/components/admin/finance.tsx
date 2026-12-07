import { qk } from '@/shared/api/endpoints'
import type { PayoutRequest } from '@/shared/api/types'
import { money } from '@/shared/lib/format'
import { Td } from '@/shared/ui/kit'

export const FIN = [qk.finance, qk.payouts, qk.admin, qk.issues]

export const CAMPAIGNS_QK = [...qk.finance, 'payment-campaigns'] as const

export const sum = (list: { amount: number }[]) => Math.round(list.reduce((s, r) => s + r.amount, 0) * 100) / 100

export const RECEIVE = '/admin/payments/receive'

export const gross = (p: PayoutRequest) => Math.round((p.amount + p.vatAmount) * 100) / 100

export function AmountCell({ p }: { p: PayoutRequest }) {
  return (
    <Td className="tabular text-right font-semibold">
      {money(gross(p))}
      <span className="block text-[11px] font-normal text-muted">{p.vatAmount ? `${money(p.amount)} + IVA` : 'Isento de IVA'}</span>
    </Td>
  )
}
