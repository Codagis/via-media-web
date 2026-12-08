import { AmountCell, FIN, gross, RECEIVE } from '@/components/admin/finance'
import { HowItWorks, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { AllCampaignsButton, CampaignCell, PaymentCampaignHeader, PaymentCampaignList } from '@/components/common/paymentCampaigns'
import { IssueNote, openIssues, ResolveIssueButton } from '@/components/common/paymentIssue'
import { ReceiptReview } from '@/components/common/payments'
import { ReceiptsBrowser } from '@/components/common/receipts'
import type { PaymentBatch, PaymentCampaign, PayoutRequest } from '@/shared/api/types'
import { date, dateTime, formatIban, money, ORG_TYPE } from '@/shared/lib/format'
import { Badge, Button, Card, CardHeader, Empty, ErrorBox, KeyValues, Loading, Modal, Notice, PageHeader, Table, Tabs, Td, Th } from '@/shared/ui/kit'
import { CircleCheck, Clock, Download, Eye, FileCode2, Landmark, Layers } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import { exportBatch, PAY, useAdminPaid, useAdminToPay, useConfirmPayoutPaid, usePayList, usePayPayments } from './container'
import './style.css'
import { confirmAction } from '@/shared/ui/feedback'

export default function PayPayments() {
  const { route, payouts, batches, camps, search, decide } = usePayPayments()
  if (payouts.isLoading || camps.isLoading) return <Loading />
  if (payouts.error || camps.error) return <ErrorBox error={payouts.error ?? camps.error} />
  const legacy = route.legacy(PAY)
  if (legacy) return <Navigate to={legacy} replace />
  if (route.inList) return <PayList payouts={payouts.data!} campaigns={camps.data!} />
  const camp = camps.data!.find((c) => c.campaignId === route.campaignId)
  if (!route.all && !camp) return <Navigate to={PAY} replace />
  const all = route.all
  const mine = payouts.data!.filter((p) => route.inCampaign(p.campaignId))
  const list = mine.filter((p) => search.match(p.beneficiaryName, p.campaignTitle, p.iban))
  const toCheck = list.filter((p) => p.status === 'INVOICE_UPLOADED').length
  const toPay = list.filter((p) => p.status === 'INVOICE_VALID' || p.status === 'APPROVED')
  const paid = list.filter((p) => p.status === 'PAID').sort((a, b) => (b.paidAt ?? '').localeCompare(a.paidAt ?? ''))
  const noMatch = search.active && (route.tab === 'topay' ? !toPay.length : route.tab === 'paid' ? !paid.length : !toCheck)
  return (
    <>
      <PaymentCampaignHeader
        base={PAY}
        area="A pagar aos participantes"
        title={camp?.title}
        sub={camp?.agencyName}
        done={camp?.payDone && !openIssues(mine.filter((p) => p.status === 'PAID'))}
        doneText="Todos os participantes desta campanha já receberam todas as prestações."
        all={all}
      />
      <Tabs
        value={route.tab}
        onChange={route.setTab}
        tabs={[
          { id: 'receipts', label: 'Por conferir', count: toCheck },
          { id: 'topay', label: 'A pagar', count: toPay.length },
          { id: 'paid', label: 'Pagos', count: paid.length },
        ]}
      />
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder={all ? 'Quem recebe, campanha ou IBAN' : 'Quem recebe ou IBAN'} />
      </ListToolbar>
      {noMatch && <NoResults onClear={() => search.setQ('')} />}
      {!noMatch && route.tab === 'receipts' && (
        <div className="space-y-4">
          <Notice tone="blue">
            {toCheck > 0 && <strong>{toCheck === 1 ? '1 recibo por conferir. ' : `${toCheck} recibos por conferir. `}</strong>}
            Abra cada recibo em Conferir e dê OK (ou recuse com o motivo): o recibo conferido passa para A pagar.
          </Notice>
          <ReceiptsBrowser
            title="Recibos por conferir"
            subtitle="Faturas-recibo das frotas e recibos verdes dos independentes. Conferido segue para A pagar."
            payouts={list}
            campaignFilter={false}
            oneCampaign={!all}
            busy={decide.isPending}
            canDecide={(p) => p.status === 'INVOICE_UPLOADED'}
            onDecide={(p, ok, note) => decide.mutate({ id: p.id, decision: ok ? 'APPROVE' : 'REJECT', note })}
          />
        </div>
      )}
      {!noMatch && route.tab === 'topay' && <AdminToPay rows={toPay} batches={batches.data ?? []} all={all} />}
      {!noMatch && route.tab === 'paid' && <AdminPaid rows={paid} batches={batches.data ?? []} all={all} />}
    </>
  )
}

function PayList({ payouts, campaigns }: { payouts: PayoutRequest[]; campaigns: PaymentCampaign[] }) {
  const { rows } = usePayList({ payouts, campaigns })
  return (
    <>
      <PageHeader title="A pagar" subtitle="O que a Via Media paga aos participantes, por campanha." actions={<AllCampaignsButton base={PAY} />} />
      <HowItWorks>
        <p>Entre na campanha para conferir os recibos e gerar o XML do banco: gerá-lo já marca os pagamentos como pagos.</p>
        <p>Um recibo conferido só fica pronto a pagar quando a agência pagou essa prestação à Via Media.</p>
        <p>O XML gera-se dentro de cada campanha, depois de a escolher. Um pagamento feito à parte no banco dá-se por pago em Marcar como pago.</p>
      </HowItWorks>
      <PaymentCampaignList rows={rows} base={PAY} openLabel="Por pagar" empty="Aparecem aqui as campanhas pagas pela Via Media (pacote com pagamentos)." />
    </>
  )
}

function CampaignOf({ p, all }: { p: PayoutRequest; all: boolean }) {
  return <CampaignCell title={p.campaignTitle} detail={`Prestação ${p.installment}`} all={all} />
}

function WhoCell({ p }: { p: PayoutRequest }) {
  return (
    <Td className="font-semibold">
      {p.beneficiaryName}
      <span className="block text-[12px] font-normal text-muted">{ORG_TYPE[p.beneficiaryType]}</span>
      <span className="tabular block text-[12px] font-normal text-graphite">{formatIban(p.iban)}</span>
    </Td>
  )
}

function AdminToPay({ rows, batches, all }: { rows: PayoutRequest[]; batches: PaymentBatch[]; all: boolean }) {
  const {
    sel,
    setSel,
    confirming,
    setConfirming,
    viewing,
    setViewing,
    paying,
    setPaying,
    ready,
    waiting,
    pending,
    selected,
    allPicked,
    total,
    create,
    markPaid,
  } = useAdminToPay({ rows, batches })
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Prontos a pagar"
          subtitle="Recibos conferidos, com a prestação da agência já recebida. Gerar o XML já marca os pagamentos como pagos."
          icon={<Layers className="size-4" />}
        />
        {ready.length ? (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
              <span className="mr-auto text-[13px] text-graphite">
                {selected.length ? (
                  <>
                    <strong>{selected.length}</strong> selecionado{selected.length === 1 ? '' : 's'} · <strong className="tabular">{money(total)}</strong>
                  </>
                ) : (
                  'Selecione os pagamentos para gerar o XML ou marcar vários como pagos.'
                )}
              </span>
              {/* Pagos à parte no banco, vários de uma vez, sem gerar o XML. */}
              <Button size="sm" variant="secondary" icon={<CircleCheck className="size-3.5" />} disabled={!selected.length} onClick={() => setPaying(selected)}>
                Marcar como pagos
              </Button>
              <Button size="sm" icon={<FileCode2 className="size-3.5" />} disabled={!selected.length} onClick={() => setConfirming(true)}>
                Gerar XML para o banco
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
                      onChange={() => setSel(allPicked ? [] : ready.map((p) => p.id))}
                    />
                  </Th>
                  <Th>Para quem</Th>
                  <Th>{all ? 'Campanha' : 'Prestação'}</Th>
                  <Th className="text-right">Valor</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {ready.map((p) => (
                  <tr key={p.id} className={sel.includes(p.id) ? 'bg-electric-50/50' : undefined}>
                    <Td>
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${p.beneficiaryName}`}
                        className="size-4 accent-[#0876f3]"
                        checked={sel.includes(p.id)}
                        onChange={() => setSel((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]))}
                      />
                    </Td>
                    <WhoCell p={p} />
                    <CampaignOf p={p} all={all} />
                    <AmountCell p={p} />
                    <Td className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button size="sm" variant="ghost" icon={<Eye className="size-3.5" />} onClick={() => setViewing(p)}>
                          Ver recibo
                        </Button>
                        {/* Um pagamento feito à parte no banco, sem XML (por exemplo, um recibo que chegou atrasado). */}
                        <Button size="sm" variant="secondary" icon={<CircleCheck className="size-3.5" />} onClick={() => setPaying([p])}>
                          Marcar como pago
                        </Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </>
        ) : (
          <Empty title="Nada pronto a pagar" icon={<CircleCheck className="size-5" />}>
            Os recibos conferidos aparecem aqui quando a agência pagar a prestação à Via Media.
          </Empty>
        )}
      </Card>

      {waiting.length > 0 && (
        <Card>
          <CardHeader
            title="À espera da prestação da agência"
            subtitle="Recibos já conferidos. Ficam prontos a pagar quando a agência pagar esta prestação e a Via Media confirmar em A receber."
            icon={<Clock className="size-4" />}
            actions={
              <Link to={all ? RECEIVE : `${RECEIVE}/${rows[0]?.campaignId ?? ''}`} className="text-[13px] font-semibold whitespace-nowrap text-electric">
                Ver em A receber
              </Link>
            }
          />
          <Table>
            <thead>
              <tr>
                <Th>Para quem</Th>
                <Th>{all ? 'Campanha' : 'Prestação'}</Th>
                <Th className="text-right">Valor</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {waiting.map((p) => (
                <tr key={p.id}>
                  <WhoCell p={p} />
                  <CampaignOf p={p} all={all} />
                  <AmountCell p={p} />
                  <Td className="text-right">
                    <Button size="sm" variant="ghost" icon={<Eye className="size-3.5" />} onClick={() => setViewing(p)}>
                      Ver recibo
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      {/* Só para lotes gerados antes de o XML passar a contar como pago. */}
      {pending.length > 0 && (
        <Card>
          <CardHeader
            title="Lotes por marcar como pagos"
            subtitle="Lotes gerados antes de o XML passar a contar como pago. Depois das transferências, marque-os como pagos."
            icon={<Layers className="size-4" />}
          />
          {pending.length ? (
            <ul className="divide-y divide-line">
              {pending.map((b) => (
                <li key={b.id}>
                  <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <p className="font-mono text-[13px] font-semibold">{b.reference}</p>
                      <p className="text-[12px] text-muted">
                        {b.items.length} {b.items.length === 1 ? 'transferência' : 'transferências'} · gerado {dateTime(b.createdAt)} por {b.createdBy}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular mr-2 text-lg font-bold">{money(b.total)}</span>
                      <Button size="sm" variant="secondary" icon={<Download className="size-3.5" />} onClick={() => exportBatch(b, 'sepa')}>
                        XML
                      </Button>
                      <Button size="sm" variant="secondary" icon={<Download className="size-3.5" />} onClick={() => exportBatch(b, 'csv')}>
                        CSV
                      </Button>
                      {b.status === 'EXPORTED' ? (
                        <Button
                          size="sm"
                          icon={<CircleCheck className="size-3.5" />}
                          loading={markPaid.isPending}
                          onClick={async () =>
                            (await confirmAction({
                              title: `Confirmar que as ${b.items.length} transferências foram feitas?`,
                              confirmLabel: 'Marcar como pago',
                            })) && markPaid.mutate(b.id)
                          }
                        >
                          Marcar como pago
                        </Button>
                      ) : (
                        <span className="text-[12px] text-muted">Descarregue o XML primeiro</span>
                      )}
                    </div>
                  </div>
                  <details className="border-t border-line/60">
                    <summary className="cursor-pointer px-5 py-2 text-[13px] font-semibold text-electric">Ver transferências</summary>
                    <Table>
                      <tbody>
                        {b.items.map((it) => (
                          <tr key={it.payoutId}>
                            <Td className="font-semibold">{it.beneficiaryName}</Td>
                            <Td className="tabular text-[12px]">{formatIban(it.iban)}</Td>
                            <Td className="text-[13px] text-muted">{it.campaignTitle}</Td>
                            <Td className="tabular text-right">{money(it.amount)}</Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </details>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="Sem lotes por pagar" />
          )}
        </Card>
      )}
      <Modal
        open={confirming && selected.length > 0}
        onClose={() => setConfirming(false)}
        title="Gerar XML e marcar como pagos"
        subtitle={`${selected.length} pagamento${selected.length === 1 ? '' : 's'} · ${money(total)}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
            <Button icon={<FileCode2 className="size-4" />} loading={create.isPending} onClick={() => create.mutate(undefined)}>
              Gerar XML e marcar como pagos
            </Button>
          </>
        }
      >
        <ul className="max-h-[40vh] divide-y divide-line overflow-y-auto rounded-[10px] border border-line text-[13px]">
          {selected.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0">
                <span className="block truncate font-semibold text-navy">{p.beneficiaryName}</span>
                <span className="block truncate text-[12px] text-muted">
                  {p.campaignTitle} · prestação {p.installment}
                </span>
              </span>
              <span className="tabular shrink-0 font-semibold">{money(gross(p))}</span>
            </li>
          ))}
        </ul>
        <Notice tone="neutral" className="mt-3">
          O ficheiro XML é descarregado para importar no homebanking, e estes pagamentos passam já para Pagos: quem recebe é avisado. Se alguém não receber,
          reporta o problema e aparece em Pagos.
        </Notice>
      </Modal>
      <ReceiptReview payout={viewing} onClose={() => setViewing(null)} />
      <ConfirmPayoutPaid list={paying} onClose={() => setPaying([])} onDone={() => setSel((s) => s.filter((id) => !paying.some((p) => p.id === id)))} />
    </div>
  )
}

function ConfirmPayoutPaid({ list, onClose, onDone }: { list: PayoutRequest[]; onClose: () => void; onDone?: () => void }) {
  const { total, save, one } = useConfirmPayoutPaid({ list, onClose, onDone })
  return (
    <Modal
      open={list.length > 0}
      onClose={onClose}
      title={one ? 'Marcar como pago' : 'Marcar como pagos'}
      subtitle={one ? `${one.campaignTitle} · prestação ${one.installment}` : `${list.length} pagamentos · ${money(total)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button icon={<CircleCheck className="size-4" />} loading={save.isPending} onClick={() => save.mutate(undefined)}>
            {one ? 'Confirmar pagamento' : `Confirmar os ${list.length} pagamentos`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {one ? (
          <KeyValues
            cols={3}
            items={[
              ['Para quem', one.beneficiaryName],
              ['IBAN', <span className="tabular">{one.iban ? formatIban(one.iban) : '—'}</span>],
              ['Valor', <span className="tabular font-semibold">{money(gross(one))}</span>],
            ]}
          />
        ) : (
          <ul className="max-h-[40vh] divide-y divide-line overflow-y-auto rounded-[10px] border border-line text-[13px]">
            {list.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-navy">{p.beneficiaryName}</span>
                  <span className="block truncate text-[12px] text-muted">
                    {p.campaignTitle} · prestação {p.installment}
                  </span>
                </span>
                <span className="tabular shrink-0 font-semibold">{money(gross(p))}</span>
              </li>
            ))}
          </ul>
        )}
        <Notice tone="neutral">
          Para pagamentos feitos à parte no banco, sem o ficheiro XML. Passam para Pagos e quem recebe é avisado. Não é preciso comprovativo: se o dinheiro não
          chegar, quem recebe reporta o problema e anexa o que for preciso na conversa.
        </Notice>
      </div>
    </Modal>
  )
}

function AdminPaid({ rows, batches, all }: { rows: PayoutRequest[]; batches: PaymentBatch[]; all: boolean }) {
  const { viewing, setViewing } = useAdminPaid()
  return (
    <Card>
      <CardHeader
        title="Pagos"
        subtitle="O que a Via Media já pagou aos participantes, com o lote (e o XML) de cada transferência. Se quem recebeu reportar um problema, aparece aqui."
      />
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
            {rows.map((p) => (
              <tr key={p.id}>
                <WhoCell p={p} />
                <CampaignOf p={p} all={all} />
                <Td>
                  <span className="whitespace-nowrap">{date(p.paidAt)}</span>
                  <span className="mt-1 block">
                    <Badge tone="green">Pago</Badge>
                  </span>
                  <BatchRef batch={batches.find((b) => b.id === p.batchId)} />
                  {!p.batchId && <span className="mt-1 block text-[11px] text-muted">À parte, sem XML{p.paidProofName ? ` · ${p.paidProofName}` : ''}</span>}
                  <IssueNote issue={p.issue} />
                </Td>
                <AmountCell p={p} />
                <Td className="text-right">
                  <div className="flex flex-col items-end gap-1">
                    <ResolveIssueButton kind="PAYOUT" id={p.id} issue={p.issue} invalidate={FIN} />
                    <Button size="sm" variant="ghost" icon={<Eye className="size-3.5" />} onClick={() => setViewing(p)}>
                      Ver recibo
                    </Button>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <Empty title="Ainda nada pago" icon={<Landmark className="size-5" />}>
          Quando gerar o XML, os pagamentos aparecem aqui.
        </Empty>
      )}
      <ReceiptReview payout={viewing} onClose={() => setViewing(null)} />
    </Card>
  )
}

function BatchRef({ batch }: { batch?: PaymentBatch }) {
  if (!batch) return null
  return (
    <button
      type="button"
      title="Descarregar o XML deste lote"
      onClick={() => void exportBatch(batch, 'sepa')}
      className="mt-1 flex items-center gap-1 font-mono text-[11px] text-electric hover:text-royal"
    >
      <Download className="size-3" />
      {batch.reference}
    </button>
  )
}
