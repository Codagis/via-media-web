import { FIN, RECEIVE, sum } from '@/components/admin/finance'
import { HowItWorks, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { AllCampaignsButton, CampaignCell, PaymentCampaignHeader, PaymentCampaignList, plural } from '@/components/common/paymentCampaigns'
import { IssueNote, ReportIssueButton } from '@/components/common/paymentIssue'
import type { PaymentCampaign, Receivable } from '@/shared/api/types'
import { date, money, RECEIVABLE_STATUS } from '@/shared/lib/format'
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
  Stat,
  StatusBadge,
  Table,
  Tabs,
  Td,
  Th,
} from '@/shared/ui/kit'
import { CircleCheck, Landmark, TriangleAlert } from 'lucide-react'
import { Navigate } from 'react-router'
import { useConfirmReceipt, useReceiveList, useReceivePayments } from './container'
import './style.css'

export default function ReceivePayments() {
  const { route, list, camps, pay, setPay, search } = useReceivePayments()
  if (list.isLoading || camps.isLoading) return <Loading />
  if (list.error || camps.error) return <ErrorBox error={list.error ?? camps.error} />
  const legacy = route.legacy(RECEIVE)
  if (legacy) return <Navigate to={legacy} replace />
  if (route.inList) return <ReceiveList receivables={list.data!} campaigns={camps.data!} />
  const camp = camps.data!.find((c) => c.campaignId === route.campaignId)
  if (!route.all && !camp) return <Navigate to={RECEIVE} replace />
  const all = route.all
  const rows = list.data!.filter((r) => route.inCampaign(r.campaignId) && search.match(r.fromName, r.campaignTitle))
  const open = rows.filter((r) => r.status !== 'PAID').sort((a, b) => Number(!!b.declaredPaidAt) - Number(!!a.declaredPaidAt) || a.dueOn.localeCompare(b.dueOn))
  const received = rows.filter((r) => r.status === 'PAID').sort((a, b) => (b.paidAt ?? '').localeCompare(a.paidAt ?? ''))
  return (
    <>
      <PaymentCampaignHeader
        base={RECEIVE}
        area="A receber da agência"
        title={camp?.title}
        sub={camp?.agencyName}
        done={camp?.receiveDone}
        doneText="A agência já pagou todas as prestações desta campanha."
        all={all}
      />
      <Tabs
        value={route.tab}
        onChange={route.setTab}
        tabs={[
          { id: 'open', label: 'A receber', count: open.length },
          { id: 'received', label: 'Recebidos', count: received.length },
        ]}
      />
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder={all ? 'Agência ou campanha' : 'Agência'} />
      </ListToolbar>
      {route.tab === 'open' ? (
        <Card>
          <CardHeader
            title="A receber da agência"
            subtitle="Uma linha por prestação. Quando a agência marca que pagou, a prestação passa logo para Recebidos."
          />
          {open.length ? (
            <Table className="[&_table]:min-w-[760px]">
              <thead>
                <tr>
                  <Th>Agência</Th>
                  <Th>{all ? 'Campanha' : 'Prestação'}</Th>
                  <Th>Data prevista</Th>
                  <Th>Estado</Th>
                  <Th className="text-right">Valor</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {open.map((r) => (
                  <tr key={r.id} className={r.declaredPaidAt ? 'bg-electric-50/40' : undefined}>
                    <Td className="font-semibold">{r.fromName}</Td>
                    <CampaignCell
                      title={r.campaignTitle.replace(/ \(\d+\/\d+\)$/, '')}
                      detail={r.installment ? `Prestação ${r.installment}` : 'Prestação única'}
                      all={all}
                    />
                    <Td>{date(r.dueOn)}</Td>
                    <Td>
                      {r.declaredPaidAt ? (
                        <>
                          <Badge tone="blue">A confirmar</Badge>
                          <span className="mt-1 block text-[11px] text-muted">A agência indica que pagou a {date(r.declaredPaidAt)}</span>
                          <IssueNote issue={r.issue} />
                        </>
                      ) : (
                        <StatusBadge map={RECEIVABLE_STATUS} value={r.status} />
                      )}
                    </Td>
                    <Td className="tabular text-right font-semibold">{money(r.amount)}</Td>
                    <Td className="text-right">
                      <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                        <Button size="sm" variant="secondary" icon={<CircleCheck className="size-3.5" />} onClick={() => setPay(r)}>
                          Marcar como recebido
                        </Button>
                        {/* A agência diz que pagou mas o dinheiro não entrou: abre a conversa com ela. */}
                        {r.declaredPaidAt && <ReportIssueButton kind="RECEIVABLE" id={r.id} payer={r.fromName} issue={r.issue} invalidate={FIN} />}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : search.active ? (
            <NoResults card={false} onClear={() => search.setQ('')} />
          ) : (
            <Empty title="Nada por receber" icon={<Landmark className="size-5" />}>
              As prestações aparecem aqui quando uma campanha com o pacote com pagamentos é publicada.
            </Empty>
          )}
        </Card>
      ) : (
        <Card>
          <CardHeader
            title="Recebidos"
            subtitle="As prestações que a agência já pagou, com o comprovativo. Se o valor não entrou na conta, reporte um problema."
          />
          {received.length ? (
            <Table>
              <thead>
                <tr>
                  <Th>Agência</Th>
                  <Th>{all ? 'Campanha' : 'Prestação'}</Th>
                  <Th>Recebido em</Th>
                  <Th>Comprovativo</Th>
                  <Th className="text-right">Valor</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {received.map((r) => (
                  <tr key={r.id}>
                    <Td className="font-semibold">{r.fromName}</Td>
                    <CampaignCell
                      title={r.campaignTitle.replace(/ \(\d+\/\d+\)$/, '')}
                      detail={r.installment ? `Prestação ${r.installment}` : 'Prestação única'}
                      all={all}
                    />
                    <Td>
                      {date(r.paidAt)}
                      <span className="mt-1 block">
                        <Badge tone="green">Recebido</Badge>
                      </span>
                      <IssueNote issue={r.issue} />
                    </Td>
                    <Td className="text-[12px]">{r.proofName ?? <span className="text-muted">—</span>}</Td>
                    <Td className="tabular text-right font-semibold">{money(r.amount)}</Td>
                    <Td className="text-right whitespace-nowrap">
                      <ReportIssueButton kind="RECEIVABLE" id={r.id} payer={r.fromName} issue={r.issue} invalidate={FIN} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : search.active ? (
            <NoResults card={false} onClear={() => search.setQ('')} />
          ) : (
            <Empty title="Ainda nada recebido" icon={<Landmark className="size-5" />}>
              Quando a agência pagar uma prestação, ela aparece aqui.
            </Empty>
          )}
        </Card>
      )}
      <ConfirmReceipt r={pay} onClose={() => setPay(null)} />
    </>
  )
}

function ReceiveList({ receivables, campaigns }: { receivables: Receivable[]; campaigns: PaymentCampaign[] }) {
  const { open, received, overdue, rows } = useReceiveList({ receivables, campaigns })
  return (
    <>
      <PageHeader title="A receber" subtitle="As prestações que as agências pagam à Via Media, por campanha." actions={<AllCampaignsButton base={RECEIVE} />} />
      <HowItWorks>
        <p>Quando a agência marca que pagou, a prestação fica recebida e os recibos já conferidos dessa prestação seguem para A pagar.</p>
        <p>Se a agência pagou sem o marcar, entre na campanha e use Marcar como recebido. Se o dinheiro não entrou, reporte um problema em Recebidos.</p>
      </HowItWorks>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat
          label="A receber"
          value={money(sum(open), 0)}
          sub={`${plural(open.length, 'prestação', 'prestações')} em aberto`}
          icon={<Landmark className="size-4" />}
        />
        <Stat
          label="Recebido"
          value={money(sum(received), 0)}
          sub={plural(received.length, 'prestação', 'prestações')}
          icon={<CircleCheck className="size-4" />}
          tone="green"
        />
        <Stat
          label="Em atraso"
          value={money(sum(overdue), 0)}
          sub={plural(overdue.length, 'prestação', 'prestações')}
          icon={<TriangleAlert className="size-4" />}
          tone={overdue.length ? 'red' : 'green'}
        />
      </div>
      <PaymentCampaignList
        rows={rows}
        base={RECEIVE}
        openLabel="Por receber"
        empty="Aparecem aqui as campanhas pagas pela Via Media (pacote com pagamentos)."
      />
    </>
  )
}

function ConfirmReceipt({ r, onClose }: { r: Receivable | null; onClose: () => void }) {
  const { proof, setProof, close, save } = useConfirmReceipt({ r, onClose })
  return (
    <Modal
      open={!!r}
      onClose={close}
      title="Marcar como recebido"
      subtitle={r?.campaignTitle}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancelar
          </Button>
          <Button
            icon={<CircleCheck className="size-4" />}
            disabled={!proof && !r?.declaredProofName}
            loading={save.isPending}
            onClick={() => save.mutate(undefined)}
          >
            Marcar como recebido
          </Button>
        </>
      }
    >
      {r && (
        <div className="space-y-4">
          <KeyValues
            cols={3}
            items={[
              ['Agência', r.fromName],
              ['Prestação', r.installment ? `${r.installment} · ${date(r.dueOn)}` : date(r.dueOn)],
              ['Valor', <span className="tabular font-semibold">{money(r.amount)}</span>],
            ]}
          />
          <Notice tone="neutral">Para quando a agência pagou mas não o marcou na plataforma.</Notice>
          {/* Quem pagou é que anexa o comprovativo: aqui só se confirma que o dinheiro entrou. */}
          {r.declaredProofName ? (
            <div className="rounded-[10px] border border-line px-3 py-2 text-[13px]">
              <span className="block text-[12px] text-muted">Comprovativo enviado pela agência</span>
              <span className="font-semibold text-navy">{r.declaredProofName}</span>
            </div>
          ) : (
            <FileField label="Comprovativo de transferência" value={proof} onChange={setProof} required hint="A agência ainda não anexou o comprovativo." />
          )}
          <Notice tone="neutral">Com a prestação recebida, os recibos já conferidos desta prestação passam para A pagar, e a agência é avisada.</Notice>
        </div>
      )}
    </Modal>
  )
}
