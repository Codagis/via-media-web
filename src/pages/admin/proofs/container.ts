import { useDateFilter, useParamState, useSearch } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { PaymentProof, ProofFlow } from '@/shared/api/types'
import { dateTime } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const PROOFS = [...qk.finance, 'payment-proofs']

export const FLOW: Record<ProofFlow, string> = {
  BRAND_TO_AGENCY: 'Marca → agência',
  AGENCY_TO_PLATFORM: 'Agência → Via Media',
  PLATFORM_BATCH: 'Via Media → participantes',
  PLATFORM_SINGLE: 'Via Media → participantes',
  AGENCY_TO_PARTICIPANT: 'Agência → participante',
}

export const flowOf = (f: ProofFlow): ProofFlow => (f === 'PLATFORM_SINGLE' ? 'PLATFORM_BATCH' : f)

export const docOf = (p: PaymentProof) => ({
  campaignTitle: p.campaignTitle || 'Vários',
  beneficiaryName: p.toName,
  fileName: p.fileName!,
  amount: p.amount,
  uploadedAt: p.paidAt,
})

export function proofsCsv(list: PaymentProof[]) {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
  const head = ['Pago em', 'Fluxo', 'Quem pagou', 'Quem recebeu', 'Campanha', 'Prestação', 'Valor', 'Comprovativo', 'Referência']
  const rows = list.map((p) => [
    dateTime(p.paidAt),
    FLOW[p.flow],
    p.fromName,
    p.toName,
    p.campaignTitle,
    p.installment ?? '',
    p.amount.toFixed(2).replace('.', ','),
    p.fileName ?? 'Sem comprovativo',
    p.reference ?? '',
  ])
  return '﻿' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')
}

/** Estado e ações de PaymentProofs. */
export function usePaymentProofs() {
  const q = useQuery({ queryKey: PROOFS, queryFn: endpoints.paymentProofs })
  const search = useSearch()
  const [flow, setFlow] = useParamState<ProofFlow>('fluxo')
  const [campaign, setCampaign] = useParamState('campanha')
  const [payer, setPayer] = useParamState('pagou')
  const [has, setHas] = useParamState<'YES' | 'NO'>('comprovativo')
  const when = useDateFilter()
  const [open, setOpen] = useState<PaymentProof | null>(null)
  return { q, search, flow, setFlow, campaign, setCampaign, payer, setPayer, has, setHas, when, open, setOpen }
}

/** Estado e ações de ProofModal. */
export function useProofModal({ p, onClose }: Pick<{ p: PaymentProof; onClose: () => void }, 'p' | 'onClose'>) {
  const [file, setFile] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const canAttach = p.flow === 'PLATFORM_BATCH'
  const attach = useAction(() => endpoints.attachBatchProof(p.sourceId, file), {
    success: 'Comprovativo anexado ao lote',
    invalidate: [PROOFS, qk.finance],
    onSuccess: onClose,
  })
  return { file, setFile, errors, setErrors, canAttach, attach }
}
