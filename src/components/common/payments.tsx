import { earliest, latest, plural, type PayCampaignRow, type Todo } from '@/components/common/paymentCampaigns'
import { IssueNote, ReportIssueButton } from '@/components/common/paymentIssue'
import { ProblemLink } from '@/components/common/problems'
import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { PaymentCampaign, PayoutEligibility, PayoutRequest } from '@/shared/api/types'
import { deviceNow } from '@/shared/lib/clock'
import { date, dateTime, formatIban, money, PAYOUT_STATUS } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { IbanField } from '@/shared/ui/inputs'
import { Badge, Button, Card, CardBody, CardHeader, cn, Empty, FileField, Modal, Notice, StatusBadge, Table, Td, Th } from '@/shared/ui/kit'
import { useQuery } from '@tanstack/react-query'
import { Banknote, FileUp, Landmark, Pencil, TriangleAlert } from 'lucide-react'
import { useState } from 'react'

export function IbanCard({ compact }: { compact?: boolean }) {
  const { data: o } = useQuery({ queryKey: qk.myOrg, queryFn: endpoints.myOrg })
  const [open, setOpen] = useState(false)
  const [iban, setIban] = useState('')
  const [proofName, setProofName] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(() => endpoints.requestIban(iban, proofName), {
    success: 'IBAN enviado: a administração vai conferir o comprovativo',
    invalidate: [qk.myOrg],
    onSuccess: () => setOpen(false),
  })
  if (!o) return null
  const request = o.ibanRequest
  return (
    <Card className={compact ? 'p-4' : ''}>
      {compact ? (
        <p className="mb-2 text-[15px] font-bold">Dados bancários</p>
      ) : (
        <CardHeader title="Dados bancários" subtitle="O IBAN para receber e o comprovativo bancário." icon={<Landmark className="size-4" />} />
      )}
      <div className={cn('space-y-3', !compact && 'p-5')}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-muted">IBAN validado</p>
            <p className="tabular text-[15px] font-semibold break-all text-navy">{formatIban(o.iban)}</p>
            <p className="truncate text-[12px] text-muted">{o.ibanProofName ? `Comprovativo: ${o.ibanProofName}` : 'Sem comprovativo validado'}</p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            icon={<Pencil className="size-3.5" />}
            onClick={() => {
              setIban('')
              setProofName('')
              setErrors({})
              setOpen(true)
            }}
          >
            {o.iban ? 'Alterar' : 'Indicar'}
          </Button>
        </div>
        {request?.status === 'PENDING' && (
          <Notice tone="amber" title="Pendente de aprovação">
            {formatIban(request.iban)} · {request.proofName}
          </Notice>
        )}
        {request?.status === 'REJECTED' && (
          <Notice tone="red" title="IBAN recusado">
            {request.note} Envie o IBAN e o comprovativo de novo.
          </Notice>
        )}
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={o.iban ? 'Alterar IBAN' : 'Indicar IBAN'}
        footer={
          <Button loading={save.isPending} onClick={() => save.mutate(undefined, { onError: (e) => e instanceof ApiError && setErrors(e.fieldErrors) })}>
            Enviar para validação
          </Button>
        }
      >
        <div className="space-y-4">
          <IbanField label="IBAN" value={iban} onChange={setIban} error={errors.iban} required />
          <FileField label="Comprovativo bancário" value={proofName} onChange={setProofName} error={errors.proofName} required />
          <Notice tone="neutral">Depois de enviar, o IBAN fica pendente de aprovação até a Via Media conferir o comprovativo.</Notice>
        </div>
      </Modal>
    </Card>
  )
}

export function useReceiveData() {
  const campaigns = useQuery({ queryKey: qk.payoutCampaigns, queryFn: endpoints.payoutCampaigns })
  const payouts = useQuery({ queryKey: qk.payouts, queryFn: endpoints.payouts })
  const elig = useQuery({ queryKey: qk.eligibility, queryFn: endpoints.payoutEligibility })
  return {
    loading: campaigns.isLoading || payouts.isLoading || elig.isLoading,
    error: campaigns.error ?? payouts.error ?? elig.error,
    campaigns: campaigns.data ?? [],
    payouts: payouts.data ?? [],
    elig: elig.data ?? [],
  }
}

export function receiveSplit(payouts: PayoutRequest[], inCampaign: (id: string) => boolean) {
  const mine = payouts.filter((p) => inCampaign(p.campaignId))
  const live = mine.filter(
    (p) => p.status !== 'REJECTED' || !mine.some((q) => q.campaignId === p.campaignId && q.installment === p.installment && q.status !== 'REJECTED'),
  )
  return { open: live.filter((p) => p.status !== 'PAID'), received: live.filter((p) => p.status === 'PAID') }
}

export const gross = (p: { amount: number; vatAmount: number }) => Math.round((p.amount + p.vatAmount) * 100) / 100

export function receiveRow(c: PaymentCampaign, payouts: PayoutRequest[], elig: PayoutEligibility[], fleet?: boolean): PayCampaignRow {
  const { open, received } = receiveSplit(payouts, (id) => id === c.campaignId)
  const e = elig.find((x) => x.campaignId === c.campaignId)
  const rejected = open.filter((p) => p.status === 'REJECTED')
  const coming = open.filter((p) => p.status !== 'REJECTED')
  const todo: Todo[] = []
  if (rejected.length) todo.push({ label: 'Recibo recusado: enviar de novo', tone: 'red' })
  else if (e?.eligible) todo.push({ label: fleet ? 'Enviar a fatura-recibo' : 'Enviar o recibo verde', tone: 'amber' })
  if (coming.length) todo.push({ label: `${plural(coming.length, 'pagamento', 'pagamentos')} por receber`, tone: 'blue' })
  if (!todo.length && e?.installment && e.nextAllowedAt) todo.push({ label: `Próxima prestação a ${date(e.nextAllowedAt)}`, tone: 'neutral' })
  const amount = coming.reduce((sum, p) => sum + gross(p), 0) + (e?.eligible ? gross({ amount: e.estimatedAmount, vatAmount: e.vatAmount }) : 0)
  const when = c.receiveDone ? latest(received.map((p) => p.paidAt)) : earliest([e?.installment ? e.nextAllowedAt : null, ...coming.map((p) => p.dueOn)])
  const settled = Math.round(received.reduce((sum, p) => sum + gross(p), 0) * 100) / 100
  return { id: c.campaignId, title: c.title, sub: `Paga: ${c.payerName}`, done: c.receiveDone, todo, open: Math.round(amount * 100) / 100, settled, date: when }
}

export function ReceiveOpen({ fleet, elig, list }: { fleet?: boolean; elig: PayoutEligibility[]; list: PayoutRequest[] }) {
  const docName = fleet ? 'a fatura-recibo' : 'o recibo verde'
  if (!elig.length && !list.length)
    return (
      <Card>
        <Empty title="Nada por receber" icon={<Banknote className="size-5" />}>
          O que já recebeu está em Recebidos.
        </Empty>
      </Card>
    )
  const rejected = list.filter((p) => p.status === 'REJECTED')
  return (
    <div className="space-y-4">
      {/* O que corrigir vem primeiro, bem visível; o cartão para enviar de novo está logo a seguir. */}
      {rejected.map((p) => {
        const when = [...p.history].reverse().find((h) => h.status === 'REJECTED')
        return (
          <div key={p.id} className="rounded-[14px] border-2 border-bad/40 bg-bad-50 p-4" role="alert">
            <p className="flex items-center gap-2 text-[15px] font-bold text-bad">
              <TriangleAlert className="size-5 shrink-0" /> {fleet ? 'Fatura-recibo recusada' : 'Recibo verde recusado'} · prestação {p.installment}
            </p>
            <p className="mt-2 text-[12px] font-semibold tracking-wide text-bad/80 uppercase">O que tem de corrigir</p>
            <p className="mt-0.5 text-[15px] font-semibold text-navy">{p.rejectionReason || 'Sem motivo indicado.'}</p>
            <p className="mt-2 text-[12px] text-graphite">
              Recusado{when ? ` por ${when.by} a ${dateTime(when.at)}` : ''} · documento enviado: {p.invoice?.fileName ?? '—'}
            </p>
            <p className="mt-2 text-[13px] text-graphite">
              Corrija o documento e carregue-o de novo em <strong>Próxima prestação</strong>, aqui em baixo, ou na conversa da recusa. O valor da prestação não
              muda.
            </p>
            {p.issue?.kind && !p.issue.resolvedAt && <ProblemLink base={fleet ? '/fleet' : '/driver'} kind={p.issue.kind} id={p.id} className="mt-2" />}
          </div>
        )
      })}
      {elig.length > 0 && (
        <section>
          <h2 className="mb-2 text-[15px] font-bold">Próxima prestação</h2>
          <p className="mb-3 text-[13px] text-muted">Carregue {docName} a partir da data indicada para pedir o pagamento.</p>
          <EligibilityCards fleet={fleet} list={elig} />
        </section>
      )}
      {list.length > 0 && (
        <section>
          <h2 className="mb-3 text-[15px] font-bold">Pedidos em curso</h2>
          <PayoutList fleet={fleet} list={list} />
        </section>
      )}
    </div>
  )
}

export function EligibilityCards({ fleet, list }: { fleet?: boolean; list: PayoutEligibility[] }) {
  return (
    <div className="grid gap-3">
      {list.map((e) => (
        <EligibilityCard key={e.campaignId} e={e} fleet={fleet} />
      ))}
    </div>
  )
}

export function EligibilityCard({ e, fleet }: { e: PayoutEligibility; fleet?: boolean }) {
  const [open, setOpen] = useState(false)
  const [fileName, setFileName] = useState('')
  const docName = fleet ? 'fatura-recibo' : 'recibo verde'
  const gross = Math.round((e.estimatedAmount + e.vatAmount) * 100) / 100
  // A data da prestação está a menos de 48 h: aviso para preparar o documento.
  const soon = !e.eligible && !!e.nextAllowedAt && !!e.installment && Date.parse(e.nextAllowedAt) - deviceNow() < 48 * 3_600_000 && e.reasons.length === 1
  const send = useAction(() => endpoints.requestPayout(e.campaignId, fileName), {
    success: 'Pagamento pedido: o documento segue para conferência',
    invalidate: [qk.payouts],
    onSuccess: () => {
      setOpen(false)
      setFileName('')
    },
  })
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-muted">{e.campaignTitle}</p>
          {e.estimatedAmount > 0 ? (
            <>
              <p className="tabular text-2xl font-bold text-navy">{money(gross)}</p>
              <p className="text-[12px] text-muted">
                {e.vatAmount ? `${money(e.estimatedAmount)} + IVA ${money(e.vatAmount)}` : `${money(e.estimatedAmount)}, isento de IVA`} · {e.lines.length}{' '}
                veículo{e.lines.length > 1 ? 's' : ''}
                {e.installment ? ` · prestação ${e.installment} de ${e.installments}` : ''}
              </p>
            </>
          ) : (
            <p className="text-[13px] text-muted">
              {e.lines.length} veículo{e.lines.length > 1 ? 's' : ''} · sem prestações por pedir
            </p>
          )}
        </div>
        {e.eligible ? (
          <Button icon={<FileUp className="size-4" />} onClick={() => setOpen(true)}>
            Carregar {docName}
          </Button>
        ) : (
          <Badge tone={soon ? 'amber' : 'neutral'}>{e.nextAllowedAt && e.installment ? `A partir de ${date(e.nextAllowedAt)}` : 'Indisponível'}</Badge>
        )}
      </div>
      {soon && (
        <Notice tone="amber" className="mt-3">
          Faltam menos de 48 h: prepare {fleet ? 'a fatura-recibo' : 'o recibo verde'} para carregar a partir de {date(e.nextAllowedAt)}.
        </Notice>
      )}
      {!e.eligible && !soon && e.reasons.length > 0 && <p className="mt-2 text-[12px] text-muted">{e.reasons.join(' ')}</p>}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Carregar ${docName}`}
        subtitle={e.campaignTitle}
        footer={
          <Button icon={<Banknote className="size-4" />} disabled={!fileName} loading={send.isPending} onClick={() => send.mutate(undefined)}>
            Pedir pagamento
          </Button>
        }
      >
        <div className="space-y-4">
          <Notice tone="blue">
            Emita {fleet ? 'a fatura-recibo' : 'o recibo verde'} em nome de {e.payerName}, no valor de <strong>{money(gross)}</strong>
            {e.vatAmount ? ` (${money(e.estimatedAmount)} + IVA ${money(e.vatAmount)})` : ' (isento de IVA)'}. O pagamento é disponibilizado em até 5 dias
            úteis. Se houver algo errado no documento, é recusado com o motivo, e pode carregar outro.
          </Notice>
          <FileField label="Documento (PDF ou imagem)" value={fileName} onChange={setFileName} required />
        </div>
      </Modal>
    </Card>
  )
}

export const STEPS = ['INVOICE_UPLOADED', 'INVOICE_VALID', 'PAID'] as const

export const stepOf = (status: PayoutRequest['status']) => STEPS.indexOf((status === 'APPROVED' ? 'INVOICE_VALID' : status) as (typeof STEPS)[number])

export function PayoutList({ fleet, list, empty }: { fleet?: boolean; list: PayoutRequest[]; empty?: string }) {
  if (!list.length)
    return (
      <Card>
        <Empty title={empty ?? 'Sem pedidos de pagamento'} icon={<Banknote className="size-5" />} />
      </Card>
    )
  return (
    <div className="grid gap-3">
      {list.map((p) => (
        <Card key={p.id}>
          <div className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-muted">{p.campaignTitle}</p>
              <p className="tabular text-xl font-bold text-navy">{money(p.amount + p.vatAmount)}</p>
              <p className="text-[12px] text-muted">
                {p.vatAmount ? `${money(p.amount)} + IVA · ` : ''}Prestação {p.installment} · {date(p.periodFrom)} → {date(p.periodTo)} · pedido{' '}
                {dateTime(p.requestedAt)}
                {p.paidBy === 'AGENCY' ? ` · pago por ${p.payerName}` : ''}
              </p>
            </div>
            <StatusBadge map={PAYOUT_STATUS} value={p.status} />
          </div>
          {p.rejectionReason && (
            <Notice tone="red" className="mx-4 mb-3" title="Recibo recusado">
              {p.rejectionReason}. Carregue o documento corrigido em Próxima prestação.
            </Notice>
          )}
          {p.status === 'INVOICE_VALID' && !p.fundsReceived && (
            <Notice tone="blue" className="mx-4 mb-3">
              Documento aceite. O pagamento segue quando a agência pagar esta prestação à Via Media.
            </Notice>
          )}
          <div className="border-t border-line px-4 py-3">
            <div className="flex gap-1">
              {STEPS.map((s, i) => {
                const reached = stepOf(p.status) >= i
                return (
                  <span
                    key={s}
                    className={cn('h-1.5 flex-1 rounded-full', p.status === 'REJECTED' ? 'bg-bad/40' : reached ? 'bg-electric' : 'bg-navy/10')}
                    title={PAYOUT_STATUS[s][0]}
                  />
                )
              })}
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] text-muted">
              <span>Enviado</span>
              <span>Aceite</span>
              <span>Pago</span>
            </div>
          </div>
          {/* Pago sem confirmação de quem recebe: se o dinheiro não chegou, avisa quem pagou. */}
          {p.status === 'PAID' && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
              <span className="text-[12px] text-muted">
                Pago {p.paidAt ? `a ${date(p.paidAt)}` : ''} por {p.payerName}
                {p.batchId ? ' · pelo ficheiro do banco (XML)' : p.paidProofName ? ' · por transferência à parte' : ''}
                <IssueNote issue={p.issue} />
              </span>
              <ReportIssueButton kind="PAYOUT" id={p.id} payer={p.payerName} issue={p.issue} invalidate={[qk.payouts]} />
            </div>
          )}
          {fleet && p.lines.length > 0 && (
            <details className="border-t border-line">
              <summary className="cursor-pointer px-4 py-2.5 text-[13px] font-semibold text-electric">Valor por veículo ({p.lines.length})</summary>
              <Table className="[&_table]:min-w-0">
                <thead>
                  <tr>
                    <Th>Matrícula</Th>
                    <Th>Motorista</Th>
                    <Th className="text-right">Valor sem IVA</Th>
                  </tr>
                </thead>
                <tbody>
                  {p.lines.map((l) => (
                    <tr key={l.campaignVehicleId}>
                      <Td className="font-semibold">{l.plate}</Td>
                      <Td>{l.driverName ?? '—'}</Td>
                      <Td className="tabular text-right">{money(l.amount)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </details>
          )}
        </Card>
      ))}
    </div>
  )
}

export { ReceiptReview } from '@/components/common/receipts'

export function PaymentsIntro({ fleet }: { fleet?: boolean }) {
  return (
    <Card>
      <CardBody className="text-[13px] text-graphite">
        <p className="font-semibold text-navy">Como funciona</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Carregue {fleet ? 'a fatura-recibo' : 'o recibo verde'} a partir da data indicada.</li>
          <li>O pagamento será disponibilizado em até 5 dias úteis.</li>
          <li>O pagamento segue. Pode ser a Via Media a pagar, ou a agência, conforme a campanha.</li>
        </ol>
        <p className="mt-2 text-muted">
          {fleet
            ? 'Os valores são por mês e sem IVA: a fatura-recibo soma o IVA de 23%.'
            : 'Os valores são por mês. No regime normal, o recibo verde soma o IVA de 23%; isento de IVA, recebe só o valor.'}
        </p>
        {fleet && (
          <p className="mt-2 text-muted">A frota recebe num único pagamento e faz o repasse aos motoristas de acordo com o contrato entre as partes.</p>
        )}
      </CardBody>
    </Card>
  )
}
