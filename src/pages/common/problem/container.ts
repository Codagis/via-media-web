import { useIndependent } from '@/components/driver/area'
import { API_MODE, ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import { fileProblem, uploadFile } from '@/shared/api/files'
import type { IssueEvent, PaymentIssueMessage } from '@/shared/api/types'
import { rememberUpload, uploadNameFor } from '@/shared/lib/fileStore'
import { issueActions, messageProblem, noteProblem, paymentLinkOf } from '@/shared/lib/paymentIssues'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'

export const EVENT_TONE: Record<IssueEvent, string> = {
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

/** O ficheiro escolhido segue para o storage (API real) ou fica no navegador (demonstração); a mensagem leva só o id. */
async function attach(file: File) {
  if (API_MODE === 'http') return (await uploadFile(file)).id
  return rememberUpload(file)
}

/** Estado e ações de ProblemPage. */
export function useProblemPage(base: string) {
  const { kind = '', id = '' } = useParams()
  const independent = useIndependent()
  const { data, isLoading, error, refetch } = useQuery({ queryKey: qk.issue(kind, id), queryFn: () => endpoints.paymentIssue(kind, id) })
  const r = data?.issue
  const messages = data?.messages ?? []
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [viewing, setViewing] = useState<PaymentIssueMessage | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [asking, setAsking] = useState(false)
  const [resolving, setResolving] = useState(false)
  const [receipt, setReceipt] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const count = messages.length
  useEffect(() => {
    void end.current?.scrollIntoView?.({ block: 'nearest' })
  }, [count])
  const send = useAction(
    async () => {
      const fileId = file ? await attach(file) : undefined
      return endpoints.sendIssueMessage(kind, id, { text: text.trim() || undefined, fileId })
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
  // O ficheiro é conferido logo ao escolher (formato e tamanho), como a API faz ao pedir o envio.
  const pickFile = (picked: File | null) => {
    const problem = picked ? fileProblem(picked) : null
    setErrors(problem ? { fileId: problem } : {})
    setFile(problem ? null : picked)
  }
  const actions = r ? issueActions(r) : null
  // Antes de enviar: texto ou ficheiro e até 2000 caracteres (como a API), e o recibo corrigido na resposta à recusa.
  const validate = () => messageProblem(text, !!file, actions?.needsFile)
  return {
    kind,
    id,
    r,
    messages,
    isLoading,
    error,
    refetch,
    actions,
    paymentLink: r ? paymentLinkOf(base, r, independent) : null,
    text,
    setText,
    file,
    setFile,
    pickFile,
    validate,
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

/**
 * Estado de AttachmentModal: na API real, o nome e o link de leitura do ficheiro (a API só os dá a quem pode ler o
 * ficheiro; os outros recebem 404); na demonstração, o ficheiro guardado no navegador.
 */
export function useAttachmentModal(message: PaymentIssueMessage | null) {
  const fileId = message?.fileId ?? null
  const http = API_MODE === 'http'
  const enabled = http && !!fileId
  const info = useQuery({ queryKey: ['files', fileId], queryFn: () => endpoints.file(fileId!), enabled, retry: false })
  const link = useQuery({ queryKey: ['files', fileId, 'download-url'], queryFn: () => endpoints.fileDownloadUrl(fileId!), enabled, retry: false })
  const name = info.data?.originalName ?? (fileId ? uploadNameFor(fileId) : null) ?? 'Anexo'
  const type = info.data?.contentType ?? ''
  return { fileId, http, info, link, name, kind: type === 'application/pdf' ? 'pdf' : type.startsWith('image/') && !/hei[cf]/.test(type) ? 'image' : 'other' }
}

/** Estado e ações de NoteModal. */
export function useNoteModal({
  onClose,
  action,
  success,
  required,
}: {
  onClose: () => void
  action: (note?: string) => Promise<unknown>
  success: string
  required?: boolean
}) {
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const close = () => {
    setNote('')
    setError(null)
    onClose()
  }
  const act = useAction(() => action(note.trim() || undefined), { success, invalidate: INVALIDATE, onSuccess: close })
  const submit = () => {
    const problem = noteProblem(note, required)
    if (problem) return setError(problem)
    act.mutate(undefined, { onError: (e) => setError(e instanceof ApiError ? (e.fieldErrors.note ?? null) : null) })
  }
  return {
    note,
    setNote: (v: string) => {
      setNote(v)
      setError(null)
    },
    error,
    close,
    act,
    submit,
  }
}
