import { FIN, gross } from '@/components/admin/finance'
import { useDateFilter, useParamState, useSearch } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { PayoutRequest, PayoutStatus } from '@/shared/api/types'
import { date, dateTime, formatIban, ORG_TYPE, PAYOUT_STATUS } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export function receiptsCsv(list: PayoutRequest[]) {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
  const eur = (n: number) => n.toFixed(2).replace('.', ',')
  const head = [
    'Enviado em',
    'Quem enviou',
    'Tipo de conta',
    'NIF',
    'IBAN',
    'Campanha',
    'Prestação',
    'Ficheiro',
    'Valor',
    'IVA',
    'Total',
    'Quem paga',
    'Estado',
    'Pago em',
  ]
  const rows = list.map((p) => [
    dateTime(p.invoice!.uploadedAt),
    p.beneficiaryName,
    ORG_TYPE[p.beneficiaryType],
    (p as { beneficiaryNif?: string }).beneficiaryNif ?? '',
    p.iban ? formatIban(p.iban) : '',
    p.campaignTitle,
    p.installment,
    p.invoice!.fileName,
    eur(p.amount),
    eur(p.vatAmount),
    eur(gross(p)),
    p.paidBy === 'AGENCY' ? 'A agência ou a marca' : 'A Via Media',
    PAYOUT_STATUS[p.status][0],
    p.paidAt ? date(p.paidAt) : '',
  ])
  return '\ufeff' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')
}

/** Estado e ações de AllReceipts. */
export function useAllReceipts() {
  const payouts = useQuery({ queryKey: [...qk.payouts, 'all-receipts'], queryFn: endpoints.allReceipts })
  const search = useSearch()
  const [campaign, setCampaign] = useParamState('campanha')
  const [who, setWho] = useParamState('quem')
  const [state, setState] = useParamState<PayoutStatus>('estado')
  const [payer, setPayer] = useParamState<'VIA_MEDIA' | 'AGENCY'>('paga')
  const when = useDateFilter()
  const [selected, setSelected] = useState<string[]>([])
  const [viewing, setViewing] = useState<PayoutRequest | null>(null)
  const decide = useAction((v: { id: string; ok: boolean; note?: string }) => endpoints.validatePayout(v.id, v.ok ? 'APPROVE' : 'REJECT', v.note), {
    success: (r) => (r.status === 'REJECTED' ? 'Recibo recusado: abriu-se uma conversa em Problemas com quem o enviou' : 'Recibo conferido'),
    invalidate: FIN,
    onSuccess: () => setViewing(null),
  })
  return { payouts, search, campaign, setCampaign, who, setWho, state, setState, payer, setPayer, when, selected, setSelected, viewing, setViewing, decide }
}
