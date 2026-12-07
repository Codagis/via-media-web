import { CAMPAIGNS_QK, FIN, sum } from '@/components/admin/finance'
import { useSearch } from '@/components/common/listTools'
import { earliest, latest, plural, usePaymentRoute, type PayCampaignRow, type Todo } from '@/components/common/paymentCampaigns'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { PaymentCampaign, Receivable } from '@/shared/api/types'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const RECEIVE_TABS = ['open', 'received'] as const

/** Estado e ações de ReceivePayments. */
export function useReceivePayments() {
  const route = usePaymentRoute(RECEIVE_TABS)
  const list = useQuery({ queryKey: [...qk.finance, 'receivables'], queryFn: endpoints.platformReceivables })
  const camps = useQuery({ queryKey: CAMPAIGNS_QK, queryFn: endpoints.paymentCampaigns })
  const [pay, setPay] = useState<Receivable | null>(null)
  const search = useSearch()
  return { route, list, camps, pay, setPay, search }
}

/** Estado e ações de ReceiveList. */
export function useReceiveList({ receivables, campaigns }: Pick<{ receivables: Receivable[]; campaigns: PaymentCampaign[] }, 'receivables' | 'campaigns'>) {
  const open = receivables.filter((r) => r.status !== 'PAID')
  const received = receivables.filter((r) => r.status === 'PAID')
  const overdue = open.filter((r) => r.status === 'OVERDUE')
  const rows = campaigns.map((c): PayCampaignRow => {
    const mine = open.filter((r) => r.campaignId === c.campaignId)
    const todo: Todo[] = []
    if (mine.some((r) => r.status === 'OVERDUE')) todo.push({ label: 'Em atraso', tone: 'red' })
    const waiting = mine.length
    if (waiting) todo.push({ label: `${plural(waiting, 'prestação', 'prestações')} por pagar pela agência`, tone: 'neutral' })
    const date = c.receiveDone ? latest(receivables.filter((r) => r.campaignId === c.campaignId).map((r) => r.paidAt)) : earliest(mine.map((r) => r.dueOn))
    return {
      id: c.campaignId,
      title: c.title,
      sub: c.agencyName,
      done: c.receiveDone,
      todo,
      open: sum(mine),
      settled: sum(receivables.filter((r) => r.campaignId === c.campaignId && r.status === 'PAID')),
      date,
    }
  })
  return { open, received, overdue, rows }
}

/** Estado e ações de ConfirmReceipt. */
export function useConfirmReceipt({ r, onClose }: Pick<{ r: Receivable | null; onClose: () => void }, 'r' | 'onClose'>) {
  const [proof, setProof] = useState('')
  const close = () => {
    setProof('')
    onClose()
  }
  const save = useAction(() => endpoints.markReceivablePaid(r!.id, proof), { success: 'Passou para Recebidos', invalidate: FIN, onSuccess: close })
  return { proof, setProof, close, save }
}
