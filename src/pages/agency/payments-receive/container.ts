import { QK } from '@/components/agency/payments'
import { earliest, latest, sumOpen, usePaymentRoute, type PayCampaignRow, type Todo } from '@/components/common/paymentCampaigns'
import { openIssues } from '@/components/common/paymentIssue'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AgencyPayments, Receivable } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const RECEIVE = '/agency/payments/receive'

export const RECEIVE_TABS = ['open', 'received'] as const

/** Estado e ações de ReceivePage. */
export function useReceivePage() {
  const { data: me } = useMe()
  const route = usePaymentRoute(RECEIVE_TABS)
  const { data, isLoading, error } = useQuery({ queryKey: QK, queryFn: endpoints.agencyPayments })
  return { me, route, data, isLoading, error }
}

/** Estado e ações de ReceiveList. */
export function useReceiveList({ data }: Pick<{ data: AgencyPayments }, 'data'>) {
  const rows = data.campaigns.map((c): PayCampaignRow => {
    const list = data.toReceive.filter((r) => r.campaignId === c.campaignId)
    const open = list.filter((r) => r.status !== 'PAID')
    const todo: Todo[] = []
    if (open.some((r) => !r.amount)) todo.push({ label: 'Indicar valor e data', tone: 'amber' })
    if (open.some((r) => r.amount && r.status === 'OVERDUE')) todo.push({ label: 'Em atraso', tone: 'red' })
    else if (open.some((r) => r.amount)) todo.push({ label: 'À espera da marca', tone: 'neutral' })
    if (openIssues(list)) todo.push({ label: 'Problema reportado à marca', tone: 'neutral' })
    const date = c.receiveDone ? latest(list.map((r) => r.paidAt)) : earliest(open.filter((r) => r.amount).map((r) => r.dueOn))
    return {
      id: c.campaignId,
      title: c.title,
      sub: list[0]?.fromName,
      done: c.receiveDone,
      todo,
      open: sumOpen(open),
      settled: sumOpen(list.filter((r) => r.status === 'PAID')),
      date,
    }
  })
  return { rows }
}

/** Estado e ações de ToReceive. */
export function useToReceive() {
  const { data: org } = useQuery({ queryKey: qk.myOrg, queryFn: endpoints.myOrg })
  const [edit, setEdit] = useState<Receivable | null>(null)
  const [confirming, setConfirming] = useState<Receivable | null>(null)
  return { org, edit, setEdit, confirming, setConfirming }
}

/** Estado e ações de ConfirmReceived. */
export function useConfirmReceived({ onClose }: Pick<{ r: Receivable | null; onClose: () => void }, 'onClose'>) {
  const save = useAction((id: string) => endpoints.markBrandPaymentPaid(id), {
    success: 'Marcado como recebido: passou para Recebidos e a marca foi avisada',
    invalidate: [QK],
    onSuccess: onClose,
  })
  return { save }
}

/** Estado e ações de BrandPaymentModal. */
export function useBrandPaymentModal({ r, onClose }: Pick<{ r: Receivable; onClose: () => void }, 'r' | 'onClose'>) {
  const [amount, setAmount] = useState(r.amount ? String(r.amount) : '')
  const [dueOn, setDueOn] = useState(r.dueOn)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(() => endpoints.updateBrandPayment(r.id, { amount: Number(amount.replace(',', '.')), dueOn }), {
    success: 'Valor e data guardados: a marca foi avisada',
    invalidate: [QK],
    onSuccess: onClose,
  })
  return { amount, setAmount, dueOn, setDueOn, errors, setErrors, save }
}
