import { FilePreview } from '@/components/common/filePreview'
import { ISSUE_STATUS } from '@/components/common/problemList'
import { ApiError } from '@/shared/api/client'
import { endpoints } from '@/shared/api/endpoints'
import type { IssueSide, PaymentIssueMessage } from '@/shared/api/types'
import { dateTime, money, PAYMENT_ISSUE } from '@/shared/lib/format'
import { Badge, Button, Card, cn, ErrorBox, Field, FileField, Loading, Modal, Notice, PageHeader, Textarea } from '@/shared/ui/kit'
import { CircleCheck, ExternalLink, FileUp, LifeBuoy, Paperclip, Send, X } from 'lucide-react'
import { Link } from 'react-router'
import { MAX_MESSAGE, MAX_NOTE } from '@/shared/lib/paymentIssues'
import { EVENT_TONE, useAttachmentModal, useNoteModal, useProblemPage } from './container'
import './style.css'

export default function ProblemPage({ base, back }: { base: string; back?: string }) {
  const {
    kind,
    id,
    r,
    messages,
    isLoading,
    error,
    refetch,
    actions,
    paymentLink,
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
  } = useProblemPage(base)
  // Chaves no corpo: o scrollIntoView pode devolver uma promessa, e o efeito não pode devolver nada além de uma função.
  // Recibo recusado: quem recebe envia o documento corrigido aqui mesmo, e ele volta a conferência.
  if (isLoading) return <Loading />
  if (error || !r)
    return (
      <Card className="space-y-3 p-5">
        <ErrorBox error={error} />
        <Button size="sm" variant="secondary" onClick={() => void refetch()}>
          Tentar de novo
        </Button>
      </Card>
    )
  const { resolved, rejection, canResend, resent, canResolve, canEscalate, needsFile, noteRequired } = actions!
  const mine = (side: IssueSide) => side === r.me
  // Na app do motorista o ecrã é sempre de telemóvel, mesmo com a janela larga: tudo numa coluna.
  const narrow = base === '/driver'
  return (
    <>
      <PageHeader
        back={back ?? `${base}/problems`}
        title={r.campaignTitle}
        subtitle={`${r.title} · ${money(r.amount)} · de ${r.payerName} para ${r.receiverName}`}
        actions={<Badge tone={ISSUE_STATUS[r.status][1]}>{ISSUE_STATUS[r.status][0]}</Badge>}
      />
      <div className={narrow ? 'grid gap-4' : 'grid gap-4 lg:grid-cols-[1fr_300px]'}>
        <Card className={cn('flex flex-col', narrow ? 'min-h-[320px]' : 'min-h-[420px]')}>
          <div className="border-b border-line px-5 py-3 text-[13px]">
            <span className="font-semibold">{PAYMENT_ISSUE[r.reason]}</span>
            <span className="text-muted">
              {' '}
              {rejection
                ? `· recusado por ${r.openedByName}${r.payerName !== r.openedByName ? ` (${r.payerName})` : ''}, ${dateTime(r.openedAt)}`
                : `· reportado por ${r.openedByName}${r.receiverName !== r.openedByName ? ` (${r.receiverName})` : ''}, ${dateTime(r.openedAt)}`}
            </span>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5" aria-live="polite">
            {!count && <p className="text-center text-[13px] text-muted">Ainda sem mensagens. Escreva abaixo para explicar o que aconteceu.</p>}
            {messages.map((m) =>
              m.event ? (
                <p key={m.id} className="text-center text-[12px] text-muted">
                  <span className={cn('inline-block rounded-full px-3 py-1', EVENT_TONE[m.event])}>
                    {m.byName} · {m.text} · {dateTime(m.at)}
                  </span>
                </p>
              ) : (
                <div key={m.id} className={cn('flex', mine(m.side) ? 'justify-end' : 'justify-start')}>
                  <div
                    className={cn(
                      'max-w-[80%] rounded-[14px] px-3.5 py-2 text-[13px]',
                      mine(m.side) ? 'bg-electric text-white' : m.side === 'PLATFORM' ? 'border border-navy/20 bg-navy/5' : 'bg-surface',
                    )}
                  >
                    <p className={cn('text-[11px] font-semibold', mine(m.side) ? 'text-white/80' : 'text-muted')}>
                      {m.byName}
                      {m.side === 'PLATFORM' ? ' · Via Media' : ''} · {dateTime(m.at)}
                    </p>
                    {m.text && <p className="whitespace-pre-wrap">{m.text}</p>}
                    {m.fileId && (
                      <button
                        type="button"
                        onClick={() => setViewing(m)}
                        className={cn(
                          'mt-1 flex max-w-full items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[12px] font-semibold',
                          mine(m.side) ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-white text-electric hover:bg-electric-50',
                        )}
                      >
                        <Paperclip className="size-3.5 shrink-0" />
                        <span className="truncate">Ver anexo</span>
                      </button>
                    )}
                  </div>
                </div>
              ),
            )}
            <div ref={end} />
          </div>
          {resolved ? (
            <div className="border-t border-line px-5 py-3 text-[13px] text-muted">
              Resolvido por {r.resolvedByName}, {dateTime(r.resolvedAt)}.
              {r.resolutionNote && (
                <span className="mt-1 block text-graphite">
                  <strong>Nota:</strong> {r.resolutionNote}
                </span>
              )}
              <span className="mt-1 block">Se voltar a acontecer, reporte um problema novo no pagamento.</span>
            </div>
          ) : (
            <form
              className="space-y-2 border-t border-line p-3"
              onSubmit={(e) => {
                e.preventDefault()
                // O Enter na caixa submete mesmo com o botão bloqueado: sem isto, a mensagem seguia duas vezes.
                if (send.isPending) return
                const invalid = validate()
                if (invalid) return setErrors(invalid)
                send.mutate(undefined, { onError: (er) => setErrors(er instanceof ApiError ? er.fieldErrors : {}) })
              }}
            >
              <div>
                {needsFile && !file && (
                  <p className="mb-1.5 text-[12px] font-semibold text-amber-700">
                    Para responder à recusa, anexe o recibo corrigido (pode juntar uma mensagem).
                  </p>
                )}
                {errors.fileId && (
                  <p id="problem-file-error" className="mb-1.5 text-[12px] text-bad">
                    {errors.fileId}
                  </p>
                )}
                {file && (
                  <span className="mb-1.5 flex max-w-full items-center gap-1.5 rounded-lg bg-surface px-2 py-1 text-[12px] font-semibold text-navy">
                    <Paperclip className="size-3.5 shrink-0 text-electric" />
                    <span className="truncate">{file.name}</span>
                    <button type="button" aria-label="Tirar o anexo" className="ml-auto text-muted hover:text-bad" onClick={() => setFile(null)}>
                      <X className="size-3.5" />
                    </button>
                  </span>
                )}
                <Textarea
                  aria-label="Mensagem"
                  aria-invalid={!!errors.text}
                  aria-describedby={errors.text ? 'problem-text-error' : undefined}
                  rows={2}
                  maxLength={MAX_MESSAGE}
                  value={text}
                  placeholder="Escreva uma mensagem…"
                  onChange={(e) => {
                    setText(e.target.value)
                    setErrors({})
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      e.currentTarget.form?.requestSubmit()
                    }
                  }}
                />
                {errors.text && (
                  <p id="problem-text-error" className="mt-1 text-[12px] text-bad">
                    {errors.text}
                  </p>
                )}
              </div>
              <input
                ref={fileInput}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,image/*"
                className="hidden"
                onChange={(e) => {
                  pickFile(e.target.files?.[0] ?? null)
                  e.target.value = ''
                }}
              />
              {/* Por baixo da caixa, à direita: anexar e enviar lado a lado. */}
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  title="Anexar ficheiro (por exemplo, um extrato)"
                  icon={<Paperclip className="size-4" />}
                  onClick={() => fileInput.current?.click()}
                >
                  {needsFile ? 'Anexar recibo corrigido' : 'Anexar ficheiro'}
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  icon={<Send className="size-4" />}
                  loading={send.isPending}
                  disabled={needsFile ? !file : !text.trim() && !file}
                >
                  Enviar
                </Button>
              </div>
            </form>
          )}
        </Card>
        <div className="space-y-3">
          {canResend && (
            <Card className="border-bad/30 p-4">
              <p className="text-[13px] font-semibold">Enviar o recibo corrigido</p>
              <p className="mt-1 text-[12px] text-muted">
                Corrija o que foi pedido e carregue o documento: volta a conferência e {r.payerName} é avisado. O valor da prestação não muda.
              </p>
              <FileField className="mt-3" label="Recibo corrigido" value={receipt} onChange={setReceipt} required />
              <Button
                className="mt-3"
                block
                icon={<FileUp className="size-4" />}
                disabled={!receipt}
                loading={resend.isPending}
                onClick={() => resend.mutate(undefined)}
              >
                Reenviar recibo
              </Button>
            </Card>
          )}
          {resent && (
            <Notice tone="blue" icon={<FileUp className="size-4" />}>
              {r.me === 'REPORTER'
                ? `Recibo corrigido enviado: ${r.payerName} vai conferi-lo.`
                : 'O recibo corrigido chegou: confira-o em Pagamentos. Ao aceitá-lo, a conversa fica resolvida.'}
            </Notice>
          )}
          {canResolve && (
            <Card className="p-4">
              <p className="text-[13px] font-semibold">{r.me === 'PLATFORM' ? 'Decisão da Via Media' : 'Já está resolvido?'}</p>
              <p className="mt-1 text-[12px] text-muted">
                {rejection && r.kind === 'PAYOUT'
                  ? 'Ao resolver, o recibo passa a Recibo aceite e segue para pagamento. Quem o enviou é avisado.'
                  : r.me === 'PLATFORM'
                    ? 'Feche o caso quando estiver decidido: os dois lados são avisados.'
                    : 'Qualquer um dos dois pode dar o problema por resolvido. A outra parte é avisada.'}
              </p>
              <Button className="mt-3" block variant="success" icon={<CircleCheck className="size-4" />} onClick={() => setResolving(true)}>
                Marcar como resolvido
              </Button>
            </Card>
          )}
          {canEscalate && (
            <Card className="p-4">
              <p className="text-[13px] font-semibold">Não se resolve?</p>
              <p className="mt-1 text-[12px] text-muted">A Via Media entra na conversa, vê o histórico e ajuda a decidir.</p>
              <Button className="mt-3" block variant="secondary" icon={<LifeBuoy className="size-4" />} onClick={() => setAsking(true)}>
                Pedir ajuda à Via Media
              </Button>
            </Card>
          )}
          {!!r.escalatedAt && (
            <Notice tone="blue" icon={<LifeBuoy className="size-4" />}>
              {r.escalatedByName ?? 'Uma das partes'} pediu ajuda à Via Media em {dateTime(r.escalatedAt)}.
            </Notice>
          )}
          {paymentLink && (
            <Link to={paymentLink} className="block text-[13px] font-semibold text-electric">
              Ver o pagamento em Pagamentos
            </Link>
          )}
        </div>
      </div>
      <AttachmentModal message={viewing} onClose={() => setViewing(null)} campaignTitle={r.campaignTitle} />
      <NoteModal
        open={asking}
        onClose={() => setAsking(false)}
        title="Pedir ajuda à Via Media"
        hint="Opcional: o que precisa que a Via Media veja."
        confirm="Pedir ajuda"
        action={(note) => endpoints.escalateIssue(kind, id, note)}
        success="Pedido enviado: a Via Media foi avisada"
      />
      <NoteModal
        open={resolving}
        onClose={() => setResolving(false)}
        title="Marcar como resolvido"
        hint={noteRequired ? 'Obrigatório: a decisão da Via Media, que os dois lados vão ler.' : 'Opcional: como ficou resolvido.'}
        required={noteRequired}
        confirm="Marcar como resolvido"
        action={(note) => endpoints.resolvePaymentIssue(kind, id, note)}
        success="Problema resolvido: a outra parte foi avisada"
      />
    </>
  )
}

function AttachmentModal({ message, onClose, campaignTitle }: { message: PaymentIssueMessage | null; onClose: () => void; campaignTitle: string }) {
  const { fileId, http, link, name, kind } = useAttachmentModal(message)
  return (
    <Modal open={!!message} wide onClose={onClose} title={name} subtitle={message ? `Enviado por ${message.byName} · ${dateTime(message.at)}` : ''}>
      {message && !http && (
        <FilePreview
          fileId={fileId}
          fileName={name}
          title={name}
          fallback={[
            `Anexo da conversa: ${campaignTitle}`,
            `Enviado por: ${message.byName}`,
            `Enviado: ${dateTime(message.at)}`,
            'Copia de demonstracao gerada pela Via Media.',
          ]}
        />
      )}
      {message && http && (link.isLoading ? <Loading /> : link.error ? <ErrorBox error={link.error} /> : null)}
      {message && http && link.data && (
        <div className="space-y-3">
          {kind === 'pdf' && <iframe title={name} src={link.data.url} className="h-[52vh] w-full rounded-lg border border-line" />}
          {kind === 'image' && <img src={link.data.url} alt={name} className="mx-auto max-h-[52vh] max-w-full rounded-lg object-contain" />}
          <a
            href={link.data.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-electric"
          >
            <ExternalLink className="size-4" />
            Abrir o ficheiro noutro separador
          </a>
        </div>
      )}
    </Modal>
  )
}

function NoteModal({
  open,
  onClose,
  title,
  hint,
  confirm,
  action,
  success,
  required,
}: {
  open: boolean
  onClose: () => void
  title: string
  hint: string
  confirm: string
  action: (note?: string) => Promise<unknown>
  success: string
  required?: boolean
}) {
  const { note, setNote, error, close, act, submit } = useNoteModal({ onClose, action, success, required })
  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancelar
          </Button>
          <Button loading={act.isPending} onClick={submit}>
            {confirm}
          </Button>
        </>
      }
    >
      <Field label="Nota" hint={hint} error={error ?? undefined} required={required}>
        <Textarea aria-label="Nota" value={note} maxLength={MAX_NOTE} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  )
}
