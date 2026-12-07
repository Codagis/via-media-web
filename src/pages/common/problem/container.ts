import { endpoints, qk } from '@/shared/api/endpoints'
import type { IssueMessage } from '@/shared/api/types'
import { rememberUpload } from '@/shared/lib/fileStore'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'

export const EVENT_TONE: Record<NonNullable<IssueMessage['event']>, string> = {
  RESOLVED: 'bg-ok-50 text-ok',
  REJECTED: 'bg-bad-50 text-bad',
  RESENT: 'bg-electric-50 text-electric',
  ESCALATED: 'bg-navy/5 text-navy',
}

export const INVALIDATE = [
  qk.issues,
  qk.payouts,
  qk.finance,
  qk.admin,
  qk.brandPayments,
  qk.campaigns,
  qk.notifications,
  ['agency-payments'],
  ['driver-payments'],
  qk.myFleetRepasses,
  qk.fleetRepasses,
  ['campaign-driver-payouts'],
]

/** Estado e ações de ProblemPage. */
export function useProblemPage() {
  const { kind = '', id = '' } = useParams()
  const { data: r, isLoading, error } = useQuery({ queryKey: [...qk.issues, kind, id], queryFn: () => endpoints.paymentIssue(kind, id) })
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [viewing, setViewing] = useState<IssueMessage | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [asking, setAsking] = useState(false)
  const [resolving, setResolving] = useState(false)
  const [receipt, setReceipt] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const count = r?.issue.messages?.length ?? 0
  useEffect(() => {
    void end.current?.scrollIntoView?.({ block: 'nearest' })
  }, [count])
  const send = useAction(
    () => {
      // O ficheiro fica guardado neste navegador; a mensagem leva o nome, e a outra parte abre-o na conversa.
      if (file) rememberUpload(file)
      return endpoints.sendIssueMessage(kind, id, text, file?.name)
    },
    {
      invalidate: INVALIDATE,
      onSuccess: () => {
        setText('')
        setFile(null)
      },
    },
  )
  const resend = useAction(() => endpoints.requestPayout(r!.campaignId, receipt), {
    success: 'Recibo corrigido enviado: volta a conferência e quem paga foi avisado',
    invalidate: [...INVALIDATE, qk.eligibility, qk.payoutCampaigns],
    onSuccess: () => setReceipt(''),
  })
  return {
    kind,
    id,
    r,
    isLoading,
    error,
    text,
    setText,
    file,
    setFile,
    viewing,
    setViewing,
    fileInput,
    errors,
    setErrors,
    asking,
    setAsking,
    resolving,
    setResolving,
    receipt,
    setReceipt,
    end,
    count,
    send,
    resend,
  }
}

/** Estado e ações de NoteModal. */
export function useNoteModal({
  onClose,
  action,
  success,
}: Pick<
  {
    open: boolean
    onClose: () => void
    title: string
    hint: string
    confirm: string
    action: (note?: string) => Promise<unknown>
    success: string
  },
  'onClose' | 'action' | 'success'
>) {
  const [note, setNote] = useState('')
  const close = () => {
    setNote('')
    onClose()
  }
  const act = useAction(() => action(note.trim() || undefined), { success, invalidate: INVALIDATE, onSuccess: close })
  return { note, setNote, close, act }
}
