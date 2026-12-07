import { PaymentCampaignHeader, PaymentCampaignList, sumOpen, type PayCampaignRow, type Todo } from '@/components/common/paymentCampaigns'
import { IssueNote, ResolveIssueButton } from '@/components/common/paymentIssue'
import { qk } from '@/shared/api/endpoints'
import type { BrandPayment } from '@/shared/api/types'
import { date, formatIban, money, RECEIVABLE_STATUS } from '@/shared/lib/format'
import {
  Badge,
  Button,
  Card,
  CardBody,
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
import { Banknote, CircleCheck, Landmark } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import { isPaid, PAY, useBrandPayPage, useConfirmPaid, useToPay } from './container'
import './style.css'

export default function BrandPayPage() {
  const { route, data, isLoading, error } = useBrandPayPage()
  if (isLoading) return <Loading />
  if (error) return <ErrorBox error={error} />
  if (route.inList) {
    const rows = data.map((p): PayCampaignRow => {
      const todo: Todo[] = []
      if (p.issue && !p.issue.resolvedAt) todo.push({ label: 'Problema reportado pela agência', tone: 'red' })
      if (!p.amount) todo.push({ label: 'Valor por indicar pela agência', tone: 'neutral' })
      else if (p.status === 'OVERDUE') todo.push({ label: 'Em atraso', tone: 'red' })
      else if (p.status === 'PENDING') todo.push({ label: `Pagar até ${date(p.dueOn)}`, tone: 'amber' })
      return {
        id: p.campaignId,
        title: p.campaignTitle,
        sub: `Para ${p.agencyName}`,
        done: p.status === 'PAID' && !(p.issue && !p.issue.resolvedAt),
        todo,
        open: isPaid(p) ? 0 : p.amount,
        settled: isPaid(p) ? p.amount : 0,
        date: isPaid(p) ? p.paidAt : p.amount ? p.dueOn : null,
      }
    })
    return (
      <>
        <PageHeader
          title="A pagar"
          subtitle="O que a sua marca paga à agência em cada campanha. Entre na campanha para ver os dados da transferência e, depois de pagar, marcar como pago com o comprovativo."
        />
        <PaymentCampaignList rows={rows} base={PAY} openLabel="Por pagar" empty="As campanhas aparecem aqui quando a agência as publica." />
      </>
    )
  }
  const p = data.find((x) => x.campaignId === route.campaignId)
  if (!p) return <Navigate to={PAY} replace />
  const open = isPaid(p) ? [] : [p]
  const paid = isPaid(p) ? [p] : []
  return (
    <>
      <PaymentCampaignHeader
        base={PAY}
        area="A pagar à agência"
        title={p.campaignTitle}
        sub={p.agencyName}
        done={p.status === 'PAID' && !(p.issue && !p.issue.resolvedAt)}
        doneText="O pagamento desta campanha está feito."
        actions={
          <Link to={`/brand/campaigns/${p.campaignId}`}>
            <Button size="sm" variant="secondary">
              Ver a campanha
            </Button>
          </Link>
        }
      />
      <Tabs
        value={route.tab}
        onChange={route.setTab}
        tabs={[
          { id: 'topay', label: 'A pagar', count: open.length },
          { id: 'paid', label: 'Pagos', count: paid.length },
        ]}
      />
      {route.tab === 'topay' ? <ToPay rows={open} agency={p} /> : <Paid rows={paid} />}
    </>
  )
}

function ToPay({ rows, agency }: { rows: BrandPayment[]; agency: BrandPayment }) {
  const { picked, setPicked, paying, setPaying, payable, selected, allPicked, toggle } = useToPay({ rows })
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Dados para a transferência"
          subtitle="A conta da agência para onde transfere o valor da campanha."
          icon={<Landmark className="size-4" />}
        />
        <CardBody>
          <KeyValues
            cols={3}
            items={[
              ['Agência', agency.agencyName],
              ['IBAN', <span className="tabular">{formatIban(agency.iban)}</span>],
              ['NIF', agency.agencyNif],
              ['Morada', agency.agencyAddress || '—'],
              ['E-mail', agency.agencyEmail],
            ]}
          />
        </CardBody>
      </Card>
      <Card>
        <CardHeader
          title="A pagar"
          subtitle="Depois de fazer a transferência, selecione e marque como pago, com o comprovativo: fica pago e a agência é avisada."
        />
        {rows.length ? (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
              <span className="mr-auto text-[13px] text-graphite">
                {selected.length ? (
                  <>
                    <strong>{selected.length}</strong> selecionado · <strong className="tabular">{money(sumOpen(selected))}</strong>
                  </>
                ) : payable.length ? (
                  'Selecione o pagamento que já fez.'
                ) : (
                  'A agência ainda não indicou o valor e a data.'
                )}
              </span>
              <Button size="sm" icon={<CircleCheck className="size-3.5" />} disabled={!selected.length} onClick={() => setPaying(selected)}>
                Marcar como pago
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
                      disabled={!payable.length}
                      onChange={() => setPicked(allPicked ? [] : payable.map((r) => r.id))}
                    />
                  </Th>
                  <Th>Para quem</Th>
                  <Th>Data de pagamento</Th>
                  <Th>Estado</Th>
                  <Th className="text-right">Valor</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={picked.includes(r.id) ? 'bg-electric-50/50' : undefined}>
                    <Td>
                      <input
                        type="checkbox"
                        aria-label={`Selecionar o pagamento a ${r.agencyName}`}
                        className="size-4 accent-[#0876f3]"
                        checked={picked.includes(r.id)}
                        disabled={!r.amount}
                        title={r.amount ? undefined : 'A agência ainda não indicou o valor'}
                        onChange={() => toggle(r.id)}
                      />
                    </Td>
                    <Td className="font-semibold">
                      {r.agencyName}
                      <span className="tabular block text-[12px] font-normal text-graphite">{formatIban(r.iban)}</span>
                    </Td>
                    <Td>{r.amount ? date(r.dueOn) : '—'}</Td>
                    <Td>{r.amount ? <StatusBadge map={RECEIVABLE_STATUS} value={r.status} /> : <Badge>Valor por indicar</Badge>}</Td>
                    <Td className="tabular text-right font-semibold">{r.amount ? money(r.amount) : '—'}</Td>
                    <Td className="text-right">
                      {r.amount > 0 && (
                        <Button size="sm" variant="secondary" icon={<CircleCheck className="size-3.5" />} onClick={() => setPaying([r])}>
                          Marcar como pago
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </>
        ) : (
          <Empty title="Nada a pagar" icon={<Banknote className="size-5" />}>
            O que já pagou está em Pagos.
          </Empty>
        )}
      </Card>
      <ConfirmPaid rows={paying} onClose={() => setPaying([])} onDone={(ids) => setPicked((x) => x.filter((k) => !ids.includes(k)))} />
    </div>
  )
}

function ConfirmPaid({ rows, onClose, onDone }: { rows: BrandPayment[]; onClose: () => void; onDone: (ids: string[]) => void }) {
  const { proof, setProof, close, save, one } = useConfirmPaid({ rows, onClose, onDone })
  return (
    <Modal
      open={rows.length > 0}
      onClose={close}
      title="Marcar como pago"
      subtitle={one?.campaignTitle}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancelar
          </Button>
          <Button icon={<CircleCheck className="size-4" />} disabled={!proof} loading={save.isPending} onClick={() => save.mutate(rows.map((r) => r.id))}>
            Confirmar pagamento
          </Button>
        </>
      }
    >
      {one && (
        <div className="space-y-4">
          <KeyValues
            cols={3}
            items={[
              ['Para quem', one.agencyName],
              ['IBAN', <span className="tabular">{formatIban(one.iban)}</span>],
              ['Valor', <span className="tabular font-semibold">{money(sumOpen(rows))}</span>],
            ]}
          />
          <FileField label="Comprovativo da transferência" value={proof} onChange={setProof} required />
          <Notice tone="neutral">
            O pagamento fica pago na hora e a agência é avisada, com o comprovativo. Se ela não o receber, reporta o problema e vê-o aqui.
          </Notice>
        </div>
      )}
    </Modal>
  )
}

function Paid({ rows }: { rows: BrandPayment[] }) {
  return (
    <Card>
      <CardHeader title="Pagos" subtitle="O que já pagou à agência, com o comprovativo. Se a agência reportar um problema, aparece aqui." />
      {rows.length ? (
        <Table>
          <thead>
            <tr>
              <Th>Para quem</Th>
              <Th>Pago em</Th>
              <Th>Estado</Th>
              <Th className="text-right">Valor</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <Td className="font-semibold">
                  {r.agencyName}
                  <span className="tabular block text-[12px] font-normal text-graphite">{formatIban(r.iban)}</span>
                </Td>
                <Td className="whitespace-nowrap">{date(r.paidAt)}</Td>
                <Td>
                  <Badge tone="green">Pago</Badge>
                  {r.proofName && (
                    <span className="mt-1 block max-w-[200px] truncate text-[11px] text-muted" title={r.proofName}>
                      Comprovativo: {r.proofName}
                    </span>
                  )}
                  <IssueNote issue={r.issue} />
                  <span className="mt-1 block">
                    <ResolveIssueButton kind="RECEIVABLE" id={r.id} issue={r.issue} invalidate={[qk.brandPayments]} />
                  </span>
                </Td>
                <Td className="tabular text-right font-semibold">{money(r.amount)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <Empty title="Ainda nada pago" icon={<Banknote className="size-5" />}>
          Quando marcar o pagamento como pago, ele aparece aqui.
        </Empty>
      )}
    </Card>
  )
}
