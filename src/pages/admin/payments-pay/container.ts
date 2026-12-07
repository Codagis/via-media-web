import { CAMPAIGNS_QK, FIN, gross } from '@/components/admin/finance'
import { useSearch } from '@/components/common/listTools'
import { earliest, latest, plural, usePaymentRoute, type PayCampaignRow, type Todo } from '@/components/common/paymentCampaigns'
import { openIssues } from '@/components/common/paymentIssue'
import { download } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { PaymentBatch, PaymentCampaign, PayoutRequest } from '@/shared/api/types'
import { toast, useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const PAY = '/admin/payments/pay'

export const PAY_TABS = ['receipts', 'topay', 'paid'] as const

export async function exportBatch(b: PaymentBatch, format: 'sepa' | 'csv') {
  try {
    const name = await download(`/finance/batches/${b.id}/export?format=${format}`)
    toast.success(`Ficheiro ${name} descarregado`, format === 'sepa' ? 'Importe-o no homebanking.' : undefined)
  } catch (e) {
    toast.fromError(e)
  }
}

/** Estado e ações de PayPayments. */
export function usePayPayments() {
  const route = usePaymentRoute(PAY_TABS)
  const payouts = useQuery({ queryKey: qk.payouts, queryFn: endpoints.payouts })
  const batches = useQuery({ queryKey: [...qk.finance, 'batches'], queryFn: endpoints.batches })
  const camps = useQuery({ queryKey: CAMPAIGNS_QK, queryFn: endpoints.paymentCampaigns })
  const search = useSearch()
  const decide = useAction((v: { id: string; decision: 'APPROVE' | 'REJECT'; note?: string }) => endpoints.validatePayout(v.id, v.decision, v.note), {
    success: (r) =>
      r.status === 'APPROVED'
        ? 'Recibo conferido: está pronto a pagar'
        : r.status === 'INVOICE_VALID'
          ? 'Recibo conferido: aguarda a prestação da empresa de publicidade'
          : 'Recibo recusado: abriu-se uma conversa em Problemas com quem o enviou',
    invalidate: FIN,
  })
  return { route, payouts, batches, camps, search, decide }
}

/** Estado e ações de PayList. */
export function usePayList({ payouts, campaigns }: Pick<{ payouts: PayoutRequest[]; campaigns: PaymentCampaign[] }, 'payouts' | 'campaigns'>) {
  const rows = campaigns.map((c): PayCampaignRow => {
    const mine = payouts.filter((p) => p.campaignId === c.campaignId)
    const toCheck = mine.filter((p) => p.status === 'INVOICE_UPLOADED').length
    const ready = mine.filter((p) => p.status === 'APPROVED' && !p.batchId).length
    const inBatch = mine.filter((p) => p.status === 'APPROVED' && p.batchId).length
    const waiting = mine.filter((p) => p.status === 'INVOICE_VALID').length
    const issues = openIssues(mine.filter((p) => p.status === 'PAID'))
    const todo: Todo[] = []
    if (issues) todo.push({ label: plural(issues, 'problema reportado', 'problemas reportados'), tone: 'red' })
    if (toCheck) todo.push({ label: `${plural(toCheck, 'recibo', 'recibos')} por conferir`, tone: 'amber' })
    if (ready) todo.push({ label: `${plural(ready, 'pronto', 'prontos')} a pagar`, tone: 'blue' })
    if (inBatch) todo.push({ label: `${inBatch} em lote por marcar como pago`, tone: 'blue' })
    if (waiting) todo.push({ label: `${waiting} à espera da agência`, tone: 'neutral' })
    const open = mine.filter((p) => p.status === 'INVOICE_VALID' || p.status === 'APPROVED')
    const done = c.payDone && !issues
    const date = done ? latest(mine.map((p) => p.paidAt)) : earliest(mine.filter((p) => p.status !== 'PAID' && p.status !== 'REJECTED').map((p) => p.dueOn))
    const settled = Math.round(mine.filter((p) => p.status === 'PAID').reduce((s, p) => s + gross(p), 0) * 100) / 100
    return {
      id: c.campaignId,
      title: c.title,
      sub: c.agencyName,
      done,
      todo,
      open: Math.round(open.reduce((s, p) => s + gross(p), 0) * 100) / 100,
      settled,
      date,
    }
  })
  return { rows }
}

/** Estado e ações de AdminToPay. */
export function useAdminToPay({ rows, batches }: Pick<{ rows: PayoutRequest[]; batches: PaymentBatch[]; all: boolean }, 'rows' | 'batches'>) {
  const [sel, setSel] = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)
  const [viewing, setViewing] = useState<PayoutRequest | null>(null)
  const [paying, setPaying] = useState<PayoutRequest[]>([])
  const ready = rows.filter((p) => p.status === 'APPROVED' && !p.batchId)
  const waiting = rows.filter((p) => p.status === 'INVOICE_VALID')
  const ids = new Set(rows.map((p) => p.id))
  const pending = batches.filter((b) => b.status !== 'PAID' && b.items.some((it) => ids.has(it.payoutId)))
  const selected = ready.filter((p) => sel.includes(p.id))
  const allPicked = ready.length > 0 && selected.length === ready.length
  const total = Math.round(selected.reduce((s, p) => s + gross(p), 0) * 100) / 100
  const create = useAction(() => endpoints.createBatch(selected.map((p) => p.id)), {
    success: (b) => `Lote ${b.reference}: ${b.items.length === 1 ? 'o pagamento passou' : `os ${b.items.length} pagamentos passaram`} para Pagos`,
    invalidate: FIN,
    onSuccess: (b) => {
      setSel([])
      setConfirming(false)
      void exportBatch(b, 'sepa')
    },
  })
  const markPaid = useAction((id: string) => endpoints.markBatchPaid(id), {
    success: 'Lote pago: quem recebe foi avisado e os pagamentos passaram para Pagos',
    invalidate: FIN,
  })
  return {
    sel,
    setSel,
    confirming,
    setConfirming,
    viewing,
    setViewing,
    paying,
    setPaying,
    ready,
    waiting,
    pending,
    selected,
    allPicked,
    total,
    create,
    markPaid,
  }
}

/** Estado e ações de ConfirmPayoutPaid. */
export function useConfirmPayoutPaid({
  list,
  onClose,
  onDone,
}: Pick<{ list: PayoutRequest[]; onClose: () => void; onDone?: () => void }, 'list' | 'onClose' | 'onDone'>) {
  const total = Math.round(list.reduce((s, p) => s + gross(p), 0) * 100) / 100
  const save = useAction(() => endpoints.markPayoutsPaid(list.map((p) => p.id)), {
    success: (r) =>
      r.length === 1 ? 'Marcado como pago: passou para Pagos e quem recebe foi avisado' : `${r.length} pagamentos marcados como pagos: quem recebe foi avisado`,
    invalidate: FIN,
    onSuccess: () => {
      onDone?.()
      onClose()
    },
  })
  const one = list.length === 1 ? list[0] : null
  return { total, save, one }
}

/** Estado e ações de AdminPaid. */
export function useAdminPaid() {
  const [viewing, setViewing] = useState<PayoutRequest | null>(null)
  return { viewing, setViewing }
}
