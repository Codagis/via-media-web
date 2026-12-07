import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AccountAlert } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { date, dateTime } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { Button, Field, Modal, Notice, Textarea } from '@/shared/ui/kit'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'

export const MINE = [...qk.alerts, 'mine']

export function AppealForm({ a, onDone }: { a: AccountAlert; onDone?: () => void }) {
  const [text, setText] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const send = useAction(() => endpoints.appealAlert(a.id, text.trim()), {
    success: 'Recurso enviado: a Via Media vai analisar e responder',
    invalidate: [MINE, [...qk.alerts, 'blocked']],
    onSuccess: onDone,
  })
  if (a.appeal)
    return (
      <Notice
        tone={a.appeal.status === 'REJECTED' ? 'red' : a.appeal.status === 'ACCEPTED' ? 'green' : 'blue'}
        title={a.appeal.status === 'PENDING' ? 'Recurso enviado' : a.appeal.status === 'ACCEPTED' ? 'Recurso aceite' : 'Recurso recusado'}
      >
        {a.appeal.status === 'PENDING' ? `Enviado em ${dateTime(a.appeal.at)}. A Via Media vai analisar e responder.` : a.appeal.answer}
      </Notice>
    )
  if (!a.active) return null
  return (
    <div className="space-y-2">
      <Field label="Recorrer desta decisão" error={errors.text} hint="Explique porque não concorda. Pode juntar o que for preciso depois, na conversa.">
        <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <Button
        variant="secondary"
        loading={send.isPending}
        onClick={() => send.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}
      >
        Enviar recurso
      </Button>
    </div>
  )
}

export function AccountAlertBanner() {
  const { data: me } = useMe()
  const qc = useQueryClient()
  const alerts = useQuery({
    queryKey: MINE,
    queryFn: endpoints.myAccountAlerts,
    enabled: !!me && me.status === 'ACTIVE' && !me.roles.some((r) => r.startsWith('PLATFORM_')),
  })
  const warning = (alerts.data ?? []).find((a) => a.kind === 'WARNING' && a.active)
  const [open, setOpen] = useState(false)
  const unseen = !!warning && !warning.seenAt
  useEffect(() => {
    if (unseen) setOpen(true)
  }, [unseen])
  if (!warning) return null
  const close = () => {
    setOpen(false)
    if (!warning.seenAt) void endpoints.markAlertSeen(warning.id).then(() => qc.invalidateQueries({ queryKey: MINE }))
  }
  return (
    <>
      <div className="mb-4 rounded-[12px] border-2 border-amber-300 bg-amber-50 p-4">
        <div className="flex flex-wrap items-start gap-3">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-amber-700" />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-navy">Alerta: risco de suspensão da conta</p>
            <p className="text-[13px] text-graphite">
              {warning.reason}
              {warning.deadline && (
                <>
                  {' '}
                  · Corrija até <strong>{date(warning.deadline)}</strong>.
                </>
              )}
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
            Ver detalhes
          </Button>
        </div>
      </div>
      <Modal
        open={open}
        onClose={close}
        title="Alerta de risco de suspensão"
        subtitle={`Enviado pela Via Media em ${dateTime(warning.sentAt)}`}
        footer={<Button onClick={close}>Li e compreendi</Button>}
      >
        <div className="space-y-4 text-[13px]">
          <p className="rounded-[10px] bg-surface p-3 whitespace-pre-line">{warning.message}</p>
          <AppealForm a={warning} />
        </div>
      </Modal>
    </>
  )
}
