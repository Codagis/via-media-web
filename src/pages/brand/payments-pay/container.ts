import { usePaymentRoute } from '@/components/common/paymentCampaigns'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { BrandPayment } from '@/shared/api/types'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const PAY = '/brand/payments/pay'

export const PAY_TABS = ['topay', 'paid'] as const

export const isPaid = (p: BrandPayment) => p.status === 'PAID'

/** Estado e ações de BrandPayPage. */
export function useBrandPayPage() {
  const route = usePaymentRoute(PAY_TABS)
  const { data = [], isLoading, error } = useQuery({ queryKey: qk.brandPayments, queryFn: endpoints.brandPayments })
  return { route, data, isLoading, error }
}

/** Estado e ações de ToPay. */
export function useToPay({ rows }: Pick<{ rows: BrandPayment[]; agency: BrandPayment }, 'rows'>) {
  const [picked, setPicked] = useState<string[]>([])
  const [paying, setPaying] = useState<BrandPayment[]>([])
  const payable = rows.filter((r) => r.amount > 0)
  const selected = payable.filter((r) => picked.includes(r.id))
  const allPicked = payable.length > 0 && selected.length === payable.length
  const toggle = (id: string) => setPicked((x) => (x.includes(id) ? x.filter((k) => k !== id) : [...x, id]))
  return { picked, setPicked, paying, setPaying, payable, selected, allPicked, toggle }
}

/** Estado e ações de ConfirmPaid. */
export function useConfirmPaid({
  rows,
  onClose,
  onDone,
}: Pick<{ rows: BrandPayment[]; onClose: () => void; onDone: (ids: string[]) => void }, 'rows' | 'onClose' | 'onDone'>) {
  const [proof, setProof] = useState('')
  const close = () => {
    setProof('')
    onClose()
  }
  const save = useAction((ids: string[]) => endpoints.markBrandPaymentsPaid(ids, proof), {
    success: 'Pago: passou para Pagos e a agência foi avisada',
    invalidate: [qk.brandPayments, qk.campaigns],
    onSuccess: (_r, ids) => {
      onDone(ids)
      close()
    },
  })
  const one = rows[0]
  return { proof, setProof, close, save, one }
}
