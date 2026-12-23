import { problemLink } from '@/components/common/problemList'
import { reportProblem } from '@/shared/lib/paymentIssues'
import { ApiError } from '@/shared/api/client'
import { endpoints } from '@/shared/api/endpoints'
import type { IssueKind, PaymentIssue, PaymentIssueReason } from '@/shared/api/types'
import { date, PAYMENT_ISSUE } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { Button, cn, Field, Modal, Notice, Textarea } from '@/shared/ui/kit'
import type { QueryKey } from '@tanstack/react-query'
import { CircleCheck, MessageSquareWarning } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'

export type Kind = IssueKind

export const REPORTABLE: PaymentIssueReason[] = ['NOT_RECEIVED', 'WRONG_AMOUNT', 'OTHER']

export function useArea() {
  return '/' + (useLocation().pathname.split('/')[1] ?? '')
}

export function IssueNote({ issue, className, wide }: { issue?: PaymentIssue | null; className?: string; wide?: boolean }) {
  const area = useArea()
  if (!issue) return null
  const open = !issue.resolvedAt
  const rejected = issue.reason === 'RECEIPT_REJECTED'
  const label = rejected ? (open ? 'Recibo recusado' : 'Recusa resolvida') : open ? 'Problema reportado' : 'Problema resolvido'
  const detail = `${PAYMENT_ISSUE[issue.reason]}${issue.note ? `: ${issue.note}` : ''} · ${issue.byName}, ${date(issue.at)}${open ? '' : ` · resolvido por ${issue.resolvedBy}, ${date(issue.resolvedAt)}`}`
  const link = issue.kind && issue.targetId ? problemLink(area, issue.kind, issue.targetId) : null
  return (
    <span title={detail} className={cn('flex flex-wrap items-center gap-x-1.5 gap-y-0.5', wide ? 'text-[12px]' : 'mt-1 text-[11px]', className)}>
      <span className={cn('inline-flex items-center gap-1 font-semibold', open ? 'text-bad' : 'text-ok')}>
        {open ? <MessageSquareWarning className="size-3.5" /> : <CircleCheck className="size-3.5" />}
        {label}
      </span>
      {open && issue.note && <span className="max-w-[180px] truncate text-muted">{issue.note}</span>}
      {link && (
        <Link to={link} className="font-semibold text-electric hover:text-royal">
          Ver conversa
        </Link>
      )}
    </span>
  )
}

export function ReportIssueButton({
  kind,
  id,
  payer,
  invalidate,
  issue,
}: {
  kind: Kind
  id: string
  payer: string
  invalidate: QueryKey[]
  issue?: PaymentIssue | null
}) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<PaymentIssueReason>('NOT_RECEIVED')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const close = () => {
    setOpen(false)
    setReason('NOT_RECEIVED')
    setNote('')
    setErrors({})
  }
  const area = useArea()
  const navigate = useNavigate()
  const send = useAction(() => endpoints.reportPaymentIssue({ kind, id, reason, note: note.trim() || undefined }), {
    success: `Problema reportado: ${payer} foi avisado`,
    invalidate,
    onSuccess: ({ issue }) => {
      close()
      navigate(problemLink(area, issue.kind, issue.id))
    },
  })
  // Um problema por resolver já está com quem pagou: não se reporta outro em cima.
  if (issue && !issue.resolvedAt) return null
  return (
    <>
      {/* Cor cheia, para se ver logo na linha do pagamento. */}
      <Button size="sm" variant="alert" icon={<MessageSquareWarning className="size-3.5" />} onClick={() => setOpen(true)}>
        Tive um problema
      </Button>
      <Modal
        open={open}
        onClose={close}
        title="Tive um problema com este pagamento"
        subtitle={`Quem pagou: ${payer}`}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={send.isPending}
              onClick={() => {
                const problem = reportProblem(reason, note)
                if (problem) return setErrors({ note: problem })
                send.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })
              }}
            >
              Avisar quem pagou
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div role="radiogroup" aria-label="O problema" className="space-y-2">
            {REPORTABLE.map((r) => (
              <label
                key={r}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-[10px] border p-3 text-[13px] font-semibold transition-colors',
                  r === reason ? 'border-electric bg-electric-50/60 text-navy' : 'border-line text-graphite hover:border-electric/40',
                )}
              >
                <input
                  type="radio"
                  name="issue-reason"
                  value={r}
                  aria-label={PAYMENT_ISSUE[r]}
                  className="size-4 accent-[#0876f3]"
                  checked={r === reason}
                  onChange={() => setReason(r)}
                />
                {PAYMENT_ISSUE[r]}
              </label>
            ))}
          </div>
          <Field label="Detalhes" error={errors.note} required={reason === 'OTHER'} hint="Segue no aviso a quem pagou.">
            <Textarea
              value={note}
              maxLength={2000}
              onChange={(e) => {
                setNote(e.target.value)
                setErrors({})
              }}
              placeholder="Ex.: a transferência ainda não entrou na conta."
            />
          </Field>
          <Notice tone="neutral">
            Abre uma conversa com {payer} em Problemas. Quando estiver resolvido, qualquer um dos dois o marca como resolvido. Se não se resolver, pode pedir
            ajuda à Via Media.
          </Notice>
        </div>
      </Modal>
    </>
  )
}

export function ResolveIssueButton({ kind, id, issue }: { kind: Kind; id: string; issue?: PaymentIssue | null; invalidate?: QueryKey[] }) {
  const area = useArea()
  const navigate = useNavigate()
  if (!issue || issue.resolvedAt) return null
  return (
    <Button size="sm" variant="secondary" icon={<MessageSquareWarning className="size-3.5" />} onClick={() => navigate(problemLink(area, kind, id))}>
      Responder
    </Button>
  )
}

export const openIssues = (items: { issue?: PaymentIssue | null }[]) => items.filter((x) => x.issue && !x.issue.resolvedAt).length
