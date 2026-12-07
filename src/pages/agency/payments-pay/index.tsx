import { PAY, QK } from '@/components/agency/payments'
import { AllCampaignsButton, CampaignCell, PaymentCampaignHeader, PaymentCampaignList } from '@/components/common/paymentCampaigns'
import { IssueNote, ResolveIssueButton } from '@/components/common/paymentIssue'
import { ReceiptReview } from '@/components/common/payments'
import { ReceiptsBrowser } from '@/components/common/receipts'
import { qk } from '@/shared/api/endpoints'
import type { AgencyPayments, PayoutRequest } from '@/shared/api/types'
import { date, formatIban, money, ORG_TYPE, PAYOUT_STATUS, RECEIVABLE_STATUS } from '@/shared/lib/format'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Empty,
  ErrorBox,
  FileField,
  KeyValues,
  Loading,
  Modal,
  Notice,
  PageHeader,
  StatusBadge,
  Table,
  Tabs,
  Td,
  Th,
} from '@/shared/ui/kit'
import { Banknote, CircleCheck, Eye, FileCode2 } from 'lucide-react'
import { Navigate } from 'react-router'
import { payArea, payState, useConfirmPaid, usePaid, usePayList, usePayPage, useReceipts, useToPay, type PayRow } from './container'
import './style.css'

export default function PayPage() {
  const { me, route, payments, receipts, org } = usePayPage()
  if (payments.isLoading || receipts.isLoading || !me) return <Loading />
  if (payments.error || receipts.error) return <ErrorBox error={payments.error ?? receipts.error} />
  const legacy = route.legacy(PAY)
  if (legacy) return <Navigate to={legacy} replace />
  if (route.inList) return <PayList payments={payments.data!} receipts={receipts.data!} />
  const camp = payments.data!.campaigns.find((c) => c.campaignId === route.campaignId)
  if (!route.all && !camp) return <Navigate to={PAY} replace />
  const st = payState(payments.data!, receipts.data!, route.inCampaign)
  // Só confere recibos quem paga aos participantes: numa campanha paga pela Via Media, é ela que confere.
  const confers = route.all ? payments.data!.campaigns.some((c) => c.paymentBy === 'AGENCY') : camp?.paymentBy === 'AGENCY'
  const tab = route.tab === 'receipts' && !confers ? 'topay' : route.tab
  return (
    <>
      <PaymentCampaignHeader
        base={PAY}
        area="A pagar"
        title={camp?.title}
        sub={camp && payArea(camp)}
        done={camp?.payDone && !st.issues}
        doneText={
          camp?.paymentBy === 'AGENCY'
            ? 'Todos os participantes já receberam todas as prestações.'
            : 'A Via Media já confirmou todas as prestações desta campanha.'
        }
        all={route.all}
      />
      <Tabs
        value={tab}
        onChange={route.setTab}
        tabs={[
          ...(confers ? [{ id: 'receipts' as const, label: 'Por conferir', count: st.toCheck }] : []),
          { id: 'topay' as const, label: 'A pagar', count: st.open.length },
          { id: 'paid' as const, label: 'Pagos', count: st.paid.length },
        ]}
      />
      {tab === 'receipts' && <Receipts payouts={st.list} direct={st.direct} toCheck={st.toCheck} all={route.all} />}
      {tab === 'topay' && <ToPay rows={st.open} xml={!!org.data?.paymentFile} all={route.all} />}
      {tab === 'paid' && <Paid rows={st.paid} all={route.all} />}
    </>
  )
}

function PayList({ payments, receipts }: { payments: AgencyPayments; receipts: PayoutRequest[] }) {
  const { rows } = usePayList({ payments, receipts })
  return (
    <>
      <PageHeader
        title="A pagar"
        subtitle="O que paga em cada campanha: aos participantes, ou as prestações à Via Media. Entre na campanha para conferir os recibos, pagar e dar baixa."
        actions={<AllCampaignsButton base={PAY} />}
      />
      <PaymentCampaignList rows={rows} base={PAY} openLabel="Por pagar" empty="As campanhas aparecem aqui quando as publica." />
    </>
  )
}

function Receipts({ payouts, direct, toCheck, all }: { payouts: PayoutRequest[]; direct: AgencyPayments['direct']; toCheck: number; all: boolean }) {
  const { decide, paysItself, viaMedia, waiting } = useReceipts({ payouts, direct })
  return (
    <div className="space-y-4">
      <Notice tone="blue">
        {toCheck > 0 && <strong>{toCheck === 1 ? '1 recibo por conferir. ' : `${toCheck} recibos por conferir. `}</strong>}
        {paysItself &&
          'Nas campanhas que paga diretamente, abra cada recibo em Conferir, veja-o e dê OK (ou recuse com o motivo): o recibo conferido passa para A pagar. '}
        {viaMedia &&
          (paysItself
            ? 'Nas campanhas pagas pela Via Media, é ela que confere e paga: aqui só consulta e descarrega.'
            : 'A Via Media confere e paga estes recibos. Aqui consulta-os, vê cada um no ecrã e descarrega os que precisar.')}
        {!paysItself && !viaMedia && 'Os recibos aparecem aqui quando os participantes os enviarem.'}
      </Notice>
      <ReceiptsBrowser
        title="Recibos por conferir"
        subtitle={
          all
            ? 'Faturas-recibo das frotas e recibos verdes dos motoristas independentes, de todas as campanhas.'
            : 'Faturas-recibo das frotas e recibos verdes dos motoristas independentes desta campanha.'
        }
        payouts={payouts}
        campaignFilter={false}
        oneCampaign={!all}
        busy={decide.isPending}
        canDecide={(p) => p.paidBy === 'AGENCY' && p.status === 'INVOICE_UPLOADED'}
        onDecide={(p, ok, note) => decide.mutate({ id: p.id, decision: ok ? 'OK' : 'REJECT', note })}
        statusNote={(p) => (p.paidBy === 'VIA_MEDIA' ? 'Quem paga: Via Media' : null)}
      />
      {waiting.length > 0 && (
        <Card>
          <CardHeader title="À espera do recibo" subtitle="Quem ainda não enviou o recibo da próxima prestação." />
          <Table>
            <thead>
              <tr>
                <Th>Quem recebe</Th>
                {all && <Th>Campanha</Th>}
                <Th>A partir de</Th>
                <Th className="text-right">Valor da prestação</Th>
              </tr>
            </thead>
            <tbody>
              {waiting.map((l) => (
                <tr key={`${l.campaign}-${l.orgId}`}>
                  <Td className="font-semibold">
                    {l.name}
                    <span className="block text-[12px] font-normal text-muted">
                      {ORG_TYPE[l.type]} · {l.vehicles} {l.vehicles === 1 ? 'carro' : 'carros'}
                    </span>
                  </Td>
                  {all && <Td className="text-[13px]">{l.campaign}</Td>}
                  <Td>{date(l.nextPaymentOn)}</Td>
                  <Td className="tabular text-right font-semibold">
                    {money(Math.round((l.amountPerMonth + l.vatAmount) * 100) / 100)}
                    <span className="block text-[11px] font-normal text-muted">{l.vatAmount ? `${money(l.amountPerMonth)} + IVA` : 'Isento de IVA'}</span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  )
}

function WhoCell({ row, iban }: { row: PayRow; iban?: boolean }) {
  return (
    <Td className="font-semibold">
      {row.name}
      <span className="block text-[12px] font-normal text-muted">{row.kind}</span>
      {iban && <span className="tabular block text-[12px] font-normal text-graphite">{formatIban(row.iban)}</span>}
    </Td>
  )
}

function AmountCell({ row }: { row: PayRow }) {
  return (
    <Td className="tabular text-right font-semibold">
      {money(row.amount)}
      <span className="block text-[11px] font-normal text-muted">{row.amountNote}</span>
    </Td>
  )
}

function ToPay({ rows, xml, all }: { rows: PayRow[]; xml: boolean; all: boolean }) {
  const { paying, setPaying, viaFile, setViaFile, viewing, setViewing, picked, setPicked, selected, allPicked, total, toggle } = useToPay({ rows })
  // Só conta o que ainda está na lista: o que já foi pago sai dela.
  return (
    <Card>
      <CardHeader
        title="A pagar"
        subtitle={
          xml
            ? 'Os recibos que conferiu e as prestações à Via Media. Selecione e gere o ficheiro XML do banco: gerá-lo já marca os pagamentos como pagos. Sem XML, marque-os como pagos depois das transferências.'
            : 'Os recibos que conferiu e as prestações à Via Media. Depois de fazer as transferências, selecione e marque como pagos.'
        }
      />
      {rows.length ? (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
            <span className="mr-auto text-[13px] text-graphite">
              {selected.length ? (
                <>
                  <strong>{selected.length}</strong> selecionado{selected.length === 1 ? '' : 's'} · <strong className="tabular">{money(total)}</strong>
                </>
              ) : (
                'Selecione os pagamentos para pagar em lote.'
              )}
            </span>
            {xml && (
              <Button
                size="sm"
                variant="secondary"
                icon={<FileCode2 className="size-3.5" />}
                disabled={!selected.length}
                onClick={() => {
                  setViaFile(true)
                  setPaying(selected)
                }}
              >
                Gerar XML para o banco
              </Button>
            )}
            <Button size="sm" icon={<CircleCheck className="size-3.5" />} disabled={!selected.length} onClick={() => setPaying(selected)}>
              Marcar como pagos
            </Button>
          </div>
          <Table>
            <thead>
              <tr>
                <Th className="w-8">
                  <input
                    type="checkbox"
                    aria-label="Selecionar todos"
                    className="size-4 accent-[#0876f3]"
                    checked={allPicked}
                    onChange={() => setPicked(allPicked ? [] : rows.map((r) => r.key))}
                  />
                </Th>
                <Th>Para quem</Th>
                <Th>{all ? 'Campanha' : 'Prestação'}</Th>
                <Th>Data e estado</Th>
                <Th className="text-right">Valor</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className={picked.includes(row.key) ? 'bg-electric-50/50' : undefined}>
                  <Td>
                    <input
                      type="checkbox"
                      aria-label={`Selecionar o pagamento a ${row.name} (${row.campaign})`}
                      className="size-4 accent-[#0876f3]"
                      checked={picked.includes(row.key)}
                      onChange={() => toggle(row.key)}
                    />
                  </Td>
                  <WhoCell row={row} iban />
                  <CampaignCell title={row.campaign} detail={row.detail} all={all} />
                  <Td className="whitespace-nowrap">
                    {date(row.date)}
                    <span className="mt-1 block">
                      {row.receivable ? (
                        <StatusBadge map={RECEIVABLE_STATUS} value={row.receivable.status} />
                      ) : (
                        <StatusBadge map={PAYOUT_STATUS} value={row.payout!.status} />
                      )}
                    </span>
                    {row.exportedAt && <span className="mt-1 block text-[11px] text-muted">No XML de {date(row.exportedAt)}</span>}
                  </Td>
                  <AmountCell row={row} />
                  <Td className="text-right">
                    <div className="flex flex-col items-end gap-1">
                      <Button size="sm" variant="secondary" icon={<CircleCheck className="size-3.5" />} onClick={() => setPaying([row])}>
                        Marcar como pago
                      </Button>
                      {row.payout && (
                        <Button size="sm" variant="ghost" icon={<Eye className="size-3.5" />} onClick={() => setViewing(row.payout!)}>
                          Ver recibo
                        </Button>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      ) : (
        <Empty title="Nada a pagar" icon={<Banknote className="size-5" />}>
          Os recibos que conferir e as prestações à Via Media aparecem aqui.
        </Empty>
      )}
      <ConfirmPaid
        rows={paying}
        viaFile={viaFile}
        onClose={() => {
          setPaying([])
          setViaFile(false)
        }}
        onDone={(keys) => setPicked((x) => x.filter((k) => !keys.includes(k)))}
      />
      <ReceiptReview payout={viewing} onClose={() => setViewing(null)} />
    </Card>
  )
}

function ConfirmPaid({ rows, viaFile, onClose, onDone }: { rows: PayRow[]; viaFile: boolean; onClose: () => void; onDone: (keys: string[]) => void }) {
  const { proof, setProof, save, one, total, toParticipants, toPlatform, needsProof } = useConfirmPaid({ rows, viaFile, onClose, onDone })
  // Ao pagar à Via Media à mão, a agência anexa o comprovativo da transferência (com o XML, o ficheiro é o registo).
  return (
    <Modal
      open={rows.length > 0}
      onClose={onClose}
      title={viaFile ? 'Gerar XML e marcar como pagos' : one ? 'Marcar como pago' : `Marcar ${rows.length} pagamentos como pagos`}
      subtitle={one ? one.campaign : `Total ${money(total)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            icon={viaFile ? <FileCode2 className="size-4" /> : <CircleCheck className="size-4" />}
            disabled={needsProof}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                rows.map((r) => r.key),
                { onSuccess: () => setProof('') },
              )
            }
          >
            {viaFile ? 'Gerar XML e marcar como pagos' : `Confirmar pagamento${one ? '' : 's'}`}
          </Button>
        </>
      }
    >
      {rows.length > 0 && (
        <div className="space-y-4">
          {one ? (
            <KeyValues
              cols={3}
              items={[
                ['Para quem', one.name],
                ['IBAN', <span className="tabular">{formatIban(one.iban)}</span>],
                ['Valor', <span className="tabular font-semibold">{money(one.amount)}</span>],
              ]}
            />
          ) : (
            <ul className="max-h-[40vh] divide-y divide-line overflow-y-auto rounded-[10px] border border-line text-[13px]">
              {rows.map((r) => (
                <li key={r.key} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-navy">{r.name}</span>
                    <span className="block truncate text-[12px] text-muted">
                      {r.campaign} · {r.detail}
                    </span>
                  </span>
                  <span className="tabular shrink-0 font-semibold">{money(r.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          {toPlatform && !viaFile && (
            <FileField
              label="Comprovativo da transferência à Via Media"
              value={proof}
              onChange={setProof}
              required
              hint="Fica junto do pagamento, do lado da Via Media."
            />
          )}
          <Notice tone="neutral">
            {viaFile
              ? 'O ficheiro XML é descarregado para importar no homebanking, e estes pagamentos passam já para Pagos.'
              : `Confirme que já fez ${one ? 'a transferência' : 'as transferências'}.`}
            {toParticipants && ' Quem recebe é avisado.'}
            {toPlatform && ' As prestações à Via Media ficam logo pagas.'}
          </Notice>
        </div>
      )}
    </Modal>
  )
}

function Paid({ rows, all }: { rows: PayRow[]; all: boolean }) {
  const { viewing, setViewing } = usePaid()
  return (
    <Card>
      <CardHeader title="Pagos" subtitle="O que já pagou: aos participantes e à Via Media. Se quem recebeu reportar um problema, aparece aqui." />
      {rows.length ? (
        <Table>
          <thead>
            <tr>
              <Th>Para quem</Th>
              <Th>{all ? 'Campanha' : 'Prestação'}</Th>
              <Th>Pago em</Th>
              <Th className="text-right">Valor</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <WhoCell row={row} iban />
                <CampaignCell title={row.campaign} detail={row.detail} all={all} />
                <Td>
                  <span className="whitespace-nowrap">{date(row.paidAt)}</span>
                  <span className="mt-1 block">
                    {row.receivable && row.receivable.status !== 'PAID' ? (
                      <>
                        <Badge tone="blue">A confirmar</Badge>
                        <span className="mt-1 block text-[11px] text-muted">A Via Media confirma o recebimento</span>
                      </>
                    ) : (
                      <Badge tone="green">Pago</Badge>
                    )}
                  </span>
                  {row.exportedAt && <span className="mt-1 block text-[11px] text-muted">No XML de {date(row.exportedAt)}</span>}
                  {(row.receivable?.declaredProofName || row.receivable?.proofName) && (
                    <span className="mt-1 block text-[11px] text-muted">Comprovativo: {row.receivable.declaredProofName || row.receivable.proofName}</span>
                  )}
                  <IssueNote issue={row.payout?.issue ?? row.receivable?.issue} />
                </Td>
                <AmountCell row={row} />
                <Td className="text-right">
                  <div className="flex flex-col items-end gap-1">
                    <ResolveIssueButton
                      kind={row.payout ? 'PAYOUT' : 'RECEIVABLE'}
                      id={row.key}
                      issue={row.payout?.issue ?? row.receivable?.issue}
                      invalidate={[QK, qk.payouts]}
                    />
                    {row.payout && (
                      <Button size="sm" variant="ghost" icon={<Eye className="size-3.5" />} onClick={() => setViewing(row.payout!)}>
                        Ver recibo
                      </Button>
                    )}
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <Empty title="Ainda nada pago" icon={<Banknote className="size-5" />}>
          Quando marcar um pagamento como pago, ele aparece aqui.
        </Empty>
      )}
      <ReceiptReview payout={viewing} onClose={() => setViewing(null)} />
    </Card>
  )
}
