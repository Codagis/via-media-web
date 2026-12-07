import { PAY, QK } from '@/components/agency/payments'
import { AllCampaignsButton, PaymentCampaignHeader, PaymentCampaignList } from '@/components/common/paymentCampaigns'
import { IssueNote, ReportIssueButton } from '@/components/common/paymentIssue'
import { ApiError } from '@/shared/api/client'
import type { AgencyPayments, Receivable } from '@/shared/api/types'
import { date, formatIban, money, RECEIVABLE_STATUS } from '@/shared/lib/format'
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Empty,
  ErrorBox,
  Field,
  Input,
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
import { Banknote, CircleCheck, Pencil } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import { RECEIVE, useBrandPaymentModal, useConfirmReceived, useReceiveList, useReceivePage, useToReceive } from './container'
import './style.css'

export default function ReceivePage() {
  const { me, route, data, isLoading, error } = useReceivePage()
  if (isLoading || !me) return <Loading />
  if (error) return <ErrorBox error={error} />
  // A marca com contrato direto não tem clientes a quem cobrar.
  if (me.directBrand) return <Navigate to={PAY} replace />
  const legacy = route.legacy(RECEIVE)
  if (legacy) return <Navigate to={legacy} replace />
  if (route.inList) return <ReceiveList data={data!} />
  const camp = data!.campaigns.find((c) => c.campaignId === route.campaignId)
  if (!route.all && !camp) return <Navigate to={RECEIVE} replace />
  const rows = data!.toReceive.filter((r) => route.inCampaign(r.campaignId))
  const open = rows.filter((r) => r.status !== 'PAID').sort((a, b) => a.dueOn.localeCompare(b.dueOn))
  const received = rows.filter((r) => r.status === 'PAID').sort((a, b) => (b.paidAt ?? '').localeCompare(a.paidAt ?? ''))
  return (
    <>
      <PaymentCampaignHeader
        base={RECEIVE}
        area="A receber da marca"
        title={camp?.title}
        sub={rows[0]?.fromName}
        done={camp?.receiveDone}
        doneText="A marca já pagou tudo nesta campanha."
        all={route.all}
      />
      <Tabs
        value={route.tab}
        onChange={route.setTab}
        tabs={[
          { id: 'open', label: 'A receber', count: open.length },
          { id: 'received', label: 'Recebidos', count: received.length },
        ]}
      />
      {route.tab === 'open' ? <ToReceive list={open} all={route.all} /> : <Received list={received} all={route.all} />}
    </>
  )
}

function ReceiveList({ data }: { data: AgencyPayments }) {
  const { rows } = useReceiveList({ data })
  return (
    <>
      <PageHeader
        title="A receber"
        subtitle="O que as marcas lhe pagam. Entre na campanha para indicar o valor e a data. Quando a marca marca que pagou, com o comprovativo, passa sozinho para Recebidos."
        actions={<AllCampaignsButton base={RECEIVE} />}
      />
      <PaymentCampaignList rows={rows} base={RECEIVE} openLabel="Por receber" empty="As campanhas aparecem aqui quando as publica." />
    </>
  )
}

function ToReceive({ list, all }: { list: Receivable[]; all: boolean }) {
  const { org, edit, setEdit, confirming, setConfirming } = useToReceive()
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Os seus dados que as marcas veem"
          subtitle="É para aqui que transferem o valor da campanha."
          actions={
            <Link to="/agency/company">
              <Button size="sm" variant="secondary">
                Alterar
              </Button>
            </Link>
          }
        />
        <CardBody>
          {org && (
            <KeyValues
              cols={3}
              items={[
                ['Empresa', org.name],
                ['IBAN', org.iban ? formatIban(org.iban) : 'Por validar'],
                ['NIF', org.nif],
                ['Morada', org.address || '—'],
                ['E-mail', org.email],
              ]}
            />
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader
          title="A receber da marca"
          subtitle="Indique o valor e a data combinados: a marca é avisada por e-mail, perto da data e no dia. Quando ela marcar que pagou, com o comprovativo, passa sozinho para Recebidos."
        />
        {list.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Marca</Th>
                {all && <Th>Campanha</Th>}
                <Th>Data prevista</Th>
                <Th>Estado</Th>
                <Th className="text-right">Valor</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <Td className="font-semibold">{r.fromName}</Td>
                  {all && <Td className="text-[13px]">{r.campaignTitle}</Td>}
                  <Td>{r.amount ? date(r.dueOn) : '—'}</Td>
                  <Td>{r.amount ? <StatusBadge map={RECEIVABLE_STATUS} value={r.status} /> : <Badge tone="amber">Por definir</Badge>}</Td>
                  <Td className="tabular text-right font-semibold">{r.amount ? money(r.amount) : '—'}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEdit(r)}>
                        {r.amount ? 'Editar' : 'Indicar'}
                      </Button>
                      {/* Para quando a marca pagou e não o marcou na plataforma. */}
                      {r.amount > 0 && (
                        <Button size="sm" variant="secondary" icon={<CircleCheck className="size-3.5" />} onClick={() => setConfirming(r)}>
                          Marcar como recebido
                        </Button>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <Empty title="Nada por receber" icon={<Banknote className="size-5" />}>
            O que já recebeu está em Recebidos.
          </Empty>
        )}
      </Card>
      {edit && <BrandPaymentModal key={edit.id} r={edit} onClose={() => setEdit(null)} />}
      <ConfirmReceived r={confirming} onClose={() => setConfirming(null)} />
    </div>
  )
}

function ConfirmReceived({ r, onClose }: { r: Receivable | null; onClose: () => void }) {
  const { save } = useConfirmReceived({ onClose })
  return (
    <Modal
      open={!!r}
      onClose={onClose}
      title="Marcar como recebido"
      subtitle={r?.campaignTitle}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button icon={<CircleCheck className="size-4" />} loading={save.isPending} onClick={() => save.mutate(r!.id)}>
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
              ['Marca', r.fromName],
              ['Data prevista', date(r.dueOn)],
              ['Valor', <span className="tabular font-semibold">{money(r.amount)}</span>],
            ]}
          />
          <Notice tone="neutral">Use quando a marca pagou mas não o marcou na plataforma. O pagamento passa para Recebidos e a marca é avisada.</Notice>
        </div>
      )}
    </Modal>
  )
}

function Received({ list, all }: { list: Receivable[]; all: boolean }) {
  return (
    <Card>
      <CardHeader
        title="Recebidos da marca"
        subtitle="O que a marca já pagou, com o comprovativo. Se o valor não entrou na conta, use Tive um problema: a marca é avisada."
      />
      {list.length ? (
        <Table>
          <thead>
            <tr>
              <Th>Marca</Th>
              {all && <Th>Campanha</Th>}
              <Th>Pago em</Th>
              <Th>Estado</Th>
              <Th className="text-right">Valor</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                <Td className="font-semibold">{r.fromName}</Td>
                {all && <Td className="text-[13px]">{r.campaignTitle}</Td>}
                <Td>{date(r.paidAt)}</Td>
                <Td>
                  <Badge tone="green">Recebido</Badge>
                  <span className="mt-1 block max-w-[220px] truncate text-[11px] text-muted" title={r.proofName ?? undefined}>
                    {r.proofName ? `Comprovativo: ${r.proofName}` : 'Marcado pela agência, sem comprovativo'}
                  </span>
                  <IssueNote issue={r.issue} />
                </Td>
                <Td className="tabular text-right font-semibold">{money(r.amount)}</Td>
                <Td className="text-right whitespace-nowrap">
                  <ReportIssueButton kind="RECEIVABLE" id={r.id} payer={r.fromName} issue={r.issue} invalidate={[QK]} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <Empty title="Ainda nada recebido" icon={<Banknote className="size-5" />}>
          Quando a marca pagar, o pagamento aparece aqui.
        </Empty>
      )}
    </Card>
  )
}

function BrandPaymentModal({ r, onClose }: { r: Receivable; onClose: () => void }) {
  const { amount, setAmount, dueOn, setDueOn, errors, setErrors, save } = useBrandPaymentModal({ r, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      title="Pagamento da marca"
      subtitle={r.campaignTitle}
      footer={
        <Button loading={save.isPending} onClick={() => save.mutate(undefined, { onError: (e) => e instanceof ApiError && setErrors(e.fieldErrors) })}>
          Guardar
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Valor combinado (€)" error={errors.amount} required>
          <Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="Data de pagamento" error={errors.dueOn} required>
          <Input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}
