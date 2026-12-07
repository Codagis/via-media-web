import { QK } from '@/components/agency/payments'
import { earliest, latest, plural, sumOpen, usePaymentRoute, type PayCampaignRow, type Todo } from '@/components/common/paymentCampaigns'
import { openIssues } from '@/components/common/paymentIssue'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AgencyPayments, PaymentCampaign, PayoutRequest, Receivable } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { money, ORG_TYPE } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const RECEIPTS_QK = [...QK, 'receipts'] as const

export const PAY_TABS = ['receipts', 'topay', 'paid'] as const

export interface PayRow {
  key: string
  name: string
  kind: string
  campaign: string
  /** A prestação: dentro de uma campanha, é o que aparece na coluna. */
  detail: string
  date: string
  iban: string | null
  amount: number
  amountNote: string
  paidAt: string | null
  /** Já foi para um ficheiro de transferências (XML). */
  exportedAt: string | null
  receivable?: Receivable
  payout?: PayoutRequest
}

export const platformRow = (r: Receivable): PayRow => ({
  key: r.id,
  name: r.toName,
  kind: 'Prestação do pacote',
  campaign: r.campaignTitle.replace(/ \(\d+\/\d+\)$/, ''),
  detail: r.installment ? `Prestação ${r.installment}` : 'Prestação única',
  date: r.dueOn,
  iban: r.toIban,
  amount: r.amount,
  amountNote: 'Participantes + gestão',
  paidAt: r.paidAt ?? r.declaredPaidAt ?? null,
  exportedAt: r.exportedAt ?? null,
  receivable: r,
})

export const participantRow = (p: PayoutRequest): PayRow => ({
  key: p.id,
  name: p.beneficiaryName,
  kind: ORG_TYPE[p.beneficiaryType],
  campaign: p.campaignTitle,
  detail: `Prestação ${p.installment}`,
  date: p.dueOn,
  iban: p.iban,
  amount: Math.round((p.amount + p.vatAmount) * 100) / 100,
  amountNote: p.vatAmount ? `${money(p.amount)} + IVA` : 'Isento de IVA',
  paidAt: p.paidAt,
  exportedAt: p.exportedAt ?? null,
  payout: p,
})

export function payState(payments: AgencyPayments, receipts: PayoutRequest[], inCampaign: (id: string) => boolean) {
  const list = receipts.filter((p) => inCampaign(p.campaignId))
  const mine = list.filter((p) => p.paidBy === 'AGENCY')
  const toPlatform = payments.toPlatform.filter((r) => inCampaign(r.campaignId))
  const open = [
    ...toPlatform.filter((r) => r.status !== 'PAID' && !r.declaredPaidAt).map(platformRow),
    ...mine.filter((p) => p.status === 'INVOICE_VALID' || p.status === 'APPROVED').map(participantRow),
  ].sort((a, b) => a.date.localeCompare(b.date))
  const paid = [
    ...toPlatform.filter((r) => r.status === 'PAID' || r.declaredPaidAt).map(platformRow),
    ...mine.filter((p) => p.status === 'PAID').map(participantRow),
  ].sort((a, b) => (b.paidAt ?? '').localeCompare(a.paidAt ?? ''))
  return {
    list,
    direct: payments.direct.filter((c) => inCampaign(c.campaignId)),
    toCheck: mine.filter((p) => p.status === 'INVOICE_UPLOADED').length,
    open,
    paid,
    /** Prestações que a agência marcou como pagas e a Via Media ainda não confirmou. */
    toConfirm: toPlatform.filter((r) => r.status !== 'PAID' && r.declaredPaidAt).length,
    /** Problemas reportados por quem recebeu, por resolver. */
    issues: openIssues([...mine.filter((p) => p.status === 'PAID'), ...toPlatform.filter((r) => r.status === 'PAID')]),
  }
}

export const payArea = (c?: PaymentCampaign) => (c?.paymentBy === 'AGENCY' ? 'A agência paga os participantes' : 'A Via Media paga os participantes')

/** Estado e ações de PayPage. */
export function usePayPage() {
  const { data: me } = useMe()
  const route = usePaymentRoute(PAY_TABS)
  const payments = useQuery({ queryKey: QK, queryFn: endpoints.agencyPayments })
  const receipts = useQuery({ queryKey: RECEIPTS_QK, queryFn: endpoints.agencyReceipts })
  const org = useQuery({ queryKey: qk.myOrg, queryFn: endpoints.myOrg })
  return { me, route, payments, receipts, org }
}

/** Estado e ações de PayList. */
export function usePayList({ payments, receipts }: Pick<{ payments: AgencyPayments; receipts: PayoutRequest[] }, 'payments' | 'receipts'>) {
  const rows = payments.campaigns.map((c): PayCampaignRow => {
    const st = payState(payments, receipts, (id) => id === c.campaignId)
    const todo: Todo[] = []
    if (st.issues) todo.push({ label: `${plural(st.issues, 'problema reportado', 'problemas reportados')}`, tone: 'red' })
    if (st.toCheck) todo.push({ label: `${plural(st.toCheck, 'recibo', 'recibos')} por conferir`, tone: 'amber' })
    if (st.open.length) todo.push({ label: `${st.open.length} a pagar`, tone: 'blue' })
    if (st.toConfirm) todo.push({ label: `${st.toConfirm} a confirmar pela Via Media`, tone: 'neutral' })
    const done = c.payDone && !st.issues
    const date = done
      ? latest(st.paid.map((r) => r.paidAt))
      : earliest([...st.open.map((r) => r.date), ...st.direct.flatMap((d) => d.lines.map((l) => l.nextPaymentOn))])
    return { id: c.campaignId, title: c.title, sub: payArea(c), done, todo, open: sumOpen(st.open), settled: sumOpen(st.paid), date }
  })
  return { rows }
}

/** Estado e ações de Receipts. */
export function useReceipts({
  payouts,
  direct,
}: Pick<{ payouts: PayoutRequest[]; direct: AgencyPayments['direct']; toCheck: number; all: boolean }, 'payouts' | 'direct'>) {
  const decide = useAction((v: { id: string; decision: 'OK' | 'REJECT'; note?: string }) => endpoints.decideAgencyPayment(v.id, v.decision, v.note), {
    success: (r) =>
      r.status === 'REJECTED' ? 'Recibo recusado: abriu-se uma conversa em Problemas com quem o enviou' : 'Recibo conferido: passou para A pagar',
    invalidate: [QK, qk.payouts, qk.issues],
  })
  const paysItself = direct.length > 0 || payouts.some((p) => p.paidBy === 'AGENCY')
  const viaMedia = payouts.some((p) => p.paidBy === 'VIA_MEDIA')
  const waiting = direct.flatMap((c) => c.lines.filter((l) => !l.request && l.nextPaymentOn).map((l) => ({ ...l, campaign: c.title })))
  return { decide, paysItself, viaMedia, waiting }
}

/** Estado e ações de ToPay. */
export function useToPay({ rows }: Pick<{ rows: PayRow[]; xml: boolean; all: boolean }, 'rows'>) {
  const [paying, setPaying] = useState<PayRow[]>([])
  const [viaFile, setViaFile] = useState(false)
  const [viewing, setViewing] = useState<PayoutRequest | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const selected = rows.filter((r) => picked.includes(r.key))
  const allPicked = rows.length > 0 && selected.length === rows.length
  const total = Math.round(selected.reduce((s, r) => s + r.amount, 0) * 100) / 100
  const toggle = (key: string) => setPicked((x) => (x.includes(key) ? x.filter((k) => k !== key) : [...x, key]))
  return { paying, setPaying, viaFile, setViaFile, viewing, setViewing, picked, setPicked, selected, allPicked, total, toggle }
}

/** Estado e ações de ConfirmPaid. */
export function useConfirmPaid({
  rows,
  viaFile,
  onClose,
  onDone,
}: Pick<{ rows: PayRow[]; viaFile: boolean; onClose: () => void; onDone: (keys: string[]) => void }, 'rows' | 'viaFile' | 'onClose' | 'onDone'>) {
  const done = {
    invalidate: [QK, qk.payouts],
    onSuccess: (_r: unknown, keys: string[]) => {
      onDone(keys)
      onClose()
    },
  }
  const [proof, setProof] = useState('')
  const mark = useAction((keys: string[]) => endpoints.markAgencyPaymentsPaid(keys, proof || undefined), {
    success: (r) => (r.count === 1 ? 'Marcado como pago: passou para Pagos' : `${r.count} pagamentos marcados como pagos: passaram para Pagos`),
    ...done,
  })
  const file = useAction(async (keys: string[]) => ({ name: await endpoints.agencyPaymentFile(keys), count: keys.length }), {
    success: (r) => `Ficheiro ${r.name} descarregado: ${r.count === 1 ? 'o pagamento passou' : `os ${r.count} pagamentos passaram`} para Pagos`,
    ...done,
  })
  const save = viaFile ? file : mark
  const one = rows.length === 1 ? rows[0] : null
  const total = Math.round(rows.reduce((s, r) => s + r.amount, 0) * 100) / 100
  const toParticipants = rows.some((r) => r.payout)
  const toPlatform = rows.some((r) => r.receivable)
  const needsProof = toPlatform && !viaFile && !proof
  return { proof, setProof, save, one, total, toParticipants, toPlatform, needsProof }
}

/** Estado e ações de Paid. */
export function usePaid() {
  const [viewing, setViewing] = useState<PayoutRequest | null>(null)
  return { viewing, setViewing }
}
