import { useSearch, useTabParam } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { DocumentKind, DocumentStatus, PlatformDocument } from '@/shared/api/types'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'

export const QK = [...qk.admin, 'documents', 'all']

export const ALL_STATUSES = 'MANUAL_REVIEW,REJECTED,VERIFYING,UPLOADED,APPROVED'

export const TABS: Record<string, { label: string; statuses: DocumentStatus[] }> = {
  review: { label: 'Por rever', statuses: ['MANUAL_REVIEW', 'UPLOADED', 'VERIFYING'] },
  rejected: { label: 'Recusados', statuses: ['REJECTED'] },
  approved: { label: 'Aprovados', statuses: ['APPROVED'] },
  all: { label: 'Todos', statuses: [] },
}

export type Tab = keyof typeof TABS

export const OWNER: Record<PlatformDocument['ownerType'], string> = { VEHICLE: 'Veículo', USER: 'Pessoa', ORGANIZATION: 'Empresa' }

export const decidable = (d: PlatformDocument) => d.status !== 'APPROVED'

/** Estado e ações de DocumentsPage. */
export function useDocumentsPage() {
  const { data = [], isLoading } = useQuery({ queryKey: QK, queryFn: () => endpoints.reviewDocuments(ALL_STATUSES) })
  const [params] = useSearchParams()
  const focus = params.get('doc')
  const target = focus ? data.find((d) => d.id === focus) : undefined
  const [tab, setTab] = useTabParam(Object.keys(TABS) as Tab[], 'review')
  useEffect(() => {
    if (!target) return
    setTab((Object.keys(TABS) as Tab[]).find((t) => t !== 'all' && TABS[t].statuses.includes(target.status)) ?? 'all')
    const t = setTimeout(() => {
      void document.getElementById(`doc-${target.id}`)?.scrollIntoView?.({ block: 'center' })
    }, 50)
    return () => clearTimeout(t)
  }, [target?.id, target?.status])
  const [kind, setKind] = useState<DocumentKind | ''>('')
  const search = useSearch()
  const [picked, setPicked] = useState<string[]>([])
  const [rejecting, setRejecting] = useState<PlatformDocument | null>(null)
  const [viewing, setViewing] = useState<PlatformDocument | null>(null)
  const [approvingMany, setApprovingMany] = useState(false)
  const approve = useAction((id: string) => endpoints.decideDocument(id, true), {
    success: 'Documento aprovado: quem enviou foi avisado',
    invalidate: [qk.admin],
  })
  return {
    data,
    isLoading,
    focus,
    tab,
    setTab,
    kind,
    setKind,
    search,
    picked,
    setPicked,
    rejecting,
    setRejecting,
    viewing,
    setViewing,
    approvingMany,
    setApprovingMany,
    approve,
  }
}

/** Estado e ações de ViewModal. */
export function useViewModal({
  doc: d,
}: Pick<
  {
    doc: PlatformDocument
    onClose: () => void
    onApprove?: () => void
    onReject?: () => void
    approving?: boolean
  },
  'doc'
>) {
  const [side, setSide] = useState<'front' | 'back'>('front')
  const back = side === 'back' && !!d.backFileName
  const fileName = back ? d.backFileName! : d.fileName
  return { side, setSide, back, fileName }
}

/** Estado e ações de RejectModal. */
export function useRejectModal({ doc, onClose }: Pick<{ doc: PlatformDocument | null; onClose: () => void }, 'doc' | 'onClose'>) {
  const [note, setNote] = useState('')
  const close = () => {
    setNote('')
    onClose()
  }
  const reject = useAction(() => endpoints.decideDocument(doc!.id, false, note.trim()), {
    success: 'Documento recusado: quem enviou foi avisado do motivo',
    invalidate: [qk.admin],
    onSuccess: close,
  })
  return { note, setNote, close, reject }
}

/** Estado e ações de ApproveManyModal. */
export function useApproveManyModal({
  docs,
  onClose,
  onDone,
}: Pick<{ docs: PlatformDocument[]; onClose: () => void; onDone: () => void }, 'docs' | 'onClose' | 'onDone'>) {
  const approveAll = useAction(
    async () => {
      for (const d of docs) await endpoints.decideDocument(d.id, true)
      return docs.length
    },
    {
      success: (n) => (n === 1 ? 'Documento aprovado' : `${n} documentos aprovados: quem enviou foi avisado`),
      invalidate: [qk.admin],
      onSuccess: () => {
        onDone()
        onClose()
      },
    },
  )
  return { approveAll }
}
