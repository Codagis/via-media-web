import { SendAlertModal } from '@/components/admin/alerts'
import { AdminUser, KIND, kindOf, receives } from '@/components/admin/users'
import { ApiError } from '@/shared/api/client'
import type { AccountAlertKind, Organization, User } from '@/shared/api/types'
import { ACCOUNT_APPROVAL, date, dateTime, formatIban, money, ROLE, TEAM_ACCESS } from '@/shared/lib/format'
import { ComboBox, PhoneField, PostalCodeField } from '@/shared/ui/inputs'
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Empty,
  Field,
  Input,
  KeyValues,
  Loading,
  Modal,
  Notice,
  PageHeader,
  StatusBadge,
  Table,
  Td,
  Textarea,
  Th,
} from '@/shared/ui/kit'
import { Ban, Pencil, TriangleAlert, Users } from 'lucide-react'
import { Link } from 'react-router'
import { PERSON, useAccountPage, useDataCard, useEditUserModal, usePaymentsCard, useStateCard, useStatusModal } from './container'
import './style.css'

export default function AccountPage() {
  const { orgId, me, isAdmin, canPay, users, orgs, loading, alerting, setAlerting, editing, setEditing, target, setTarget } = useAccountPage()
  if (loading) return <Loading />
  const o = orgs.find((x) => x.id === orgId)
  if (!o)
    return (
      <>
        <PageHeader title="Conta" back="/admin/users" />
        <Card>
          <Empty title="Conta não encontrada" icon={<Users className="size-5" />} />
        </Card>
      </>
    )
  const people = users.filter((u) => u.orgId === o.id).sort((a, b) => a.name.localeCompare(b.name))
  const kind = kindOf(o)
  return (
    <>
      <PageHeader
        title={o.name}
        subtitle={`${KIND[kind]}${o.nif ? ` · NIF ${o.nif}` : ''} · criada em ${date(o.createdAt)}`}
        back="/admin/users"
        actions={<StatusBadge map={ACCOUNT_APPROVAL} value={o.approval} />}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <StateCard o={o} isAdmin={isAdmin} />
        <PaymentsCard o={o} isAdmin={isAdmin} canPay={canPay} />
        <div className="lg:col-span-2">
          <DataCard key={o.id + o.name + o.email + o.address} o={o} isAdmin={isAdmin} />
        </div>
        <Card className="lg:col-span-2">
          <CardHeader
            title="Pessoas e acessos"
            subtitle={
              kind === 'TEAM'
                ? 'Cada pessoa da equipa pode ter um ou vários níveis de acesso.'
                : 'Quem entra nesta conta. Enviar alerta ou bloquear, com a mensagem registada.'
            }
          />
          {kind === 'TEAM' && (
            <CardBody className="pb-0">
              <AccessLevels />
            </CardBody>
          )}
          {people.length ? (
            <Table className="[&_table]:min-w-[600px]">
              <thead>
                <tr>
                  <Th>Pessoa</Th>
                  <Th>Acesso</Th>
                  <Th>Estado</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {people.map((u) => (
                  <tr key={u.id}>
                    <Td className="font-semibold">
                      {u.name}
                      <span className="block text-[12px] font-normal text-muted">
                        {u.email} · {u.phone}
                      </span>
                    </Td>
                    <Td className="text-[13px]">{u.roles.map((r) => ROLE[r]).join(', ')}</Td>
                    <Td>
                      <Badge tone={PERSON[u.status][1]}>{PERSON[u.status][0]}</Badge>
                      {u.warning && u.status === 'ACTIVE' && (
                        <span className="mt-1 block">
                          <Badge tone="amber">Com alerta</Badge>
                        </span>
                      )}
                      {(u.statusReason || u.warning) && (
                        <span className="mt-1 block max-w-[200px] text-[11px] text-muted">{u.status === 'ACTIVE' ? u.warning : u.statusReason}</span>
                      )}
                    </Td>
                    <Td className="text-right">
                      {isAdmin && (
                        <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(u)}>
                          Editar
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <Empty title="Ninguém nesta conta" icon={<Users className="size-5" />} />
          )}
        </Card>
      </div>
      <StatusModal target={target} onClose={() => setTarget(null)} />
      {editing && (
        <EditUserModal
          key={editing.id}
          user={editing}
          self={editing.id === me?.id}
          onClose={() => setEditing(null)}
          onStatus={(status) => {
            setEditing(null)
            setTarget({ user: editing, status })
          }}
          onAlert={(kind) => {
            setEditing(null)
            setAlerting({ userId: editing.id, kind })
          }}
        />
      )}
      {alerting && <SendAlertModal userId={alerting.userId} kind={alerting.kind} onClose={() => setAlerting(null)} />}
    </>
  )
}

function StateCard({ o, isAdmin }: { o: Organization; isAdmin: boolean }) {
  const { note, setNote, decide } = useStateCard({ o })
  return (
    <Card>
      <CardHeader title="Estado" actions={<StatusBadge map={ACCOUNT_APPROVAL} value={o.approval} />} />
      <CardBody className="space-y-3 text-[13px]">
        {o.approval === 'APPROVED' && (
          <p className="text-graphite">Conta validada: pode trabalhar na plataforma. Para tirar o acesso a alguém, suspenda a pessoa em Pessoas e acessos.</p>
        )}
        {o.approval === 'REJECTED' && <p className="text-graphite">Conta recusada{o.approvalNote ? `: ${o.approvalNote}` : '.'}</p>}
        {o.approval === 'PENDING' && (
          <>
            <p className="text-graphite">
              A conta ainda não foi validada. Os documentos enviados estão em{' '}
              <Link to="/admin/accounts" className="font-semibold text-electric">
                Validar contas
              </Link>
              .
            </p>
            {isAdmin && (
              <>
                <Input placeholder="Nota (obrigatória para recusar)" value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="danger" loading={decide.isPending && decide.variables === false} onClick={() => decide.mutate(false)}>
                    Recusar
                  </Button>
                  <Button variant="success" loading={decide.isPending && decide.variables === true} onClick={() => decide.mutate(true)}>
                    Aprovar conta
                  </Button>
                </div>
              </>
            )}
          </>
        )}
        {o.reputation != null && <p className="tabular text-muted">Reputação {o.reputation}</p>}
      </CardBody>
    </Card>
  )
}

function PaymentsCard({ o, isAdmin, canPay }: { o: Organization; isAdmin: boolean; canPay: boolean }) {
  const { note, setNote, decide, plans, setPlan, req, agency, plan } = usePaymentsCard({ o })
  return (
    <Card>
      <CardHeader title="Pagamentos" />
      <CardBody className="space-y-4 text-[13px]">
        {receives(o) ? (
          <KeyValues
            items={[
              ['IBAN validado', o.iban ? <span className="tabular">{formatIban(o.iban)}</span> : <Badge tone="red">Em falta</Badge>],
              ['Comprovativo bancário', o.ibanProofName || '—'],
            ]}
          />
        ) : (
          <p className="text-graphite">Esta conta não recebe pagamentos da Via Media: não precisa de IBAN.</p>
        )}
        {req?.status === 'PENDING' && (
          <div className="space-y-2 rounded-[10px] border border-amber-200 bg-amber-50/60 p-3">
            <p className="font-semibold">IBAN novo por conferir · pedido {dateTime(req.requestedAt)}</p>
            <KeyValues
              items={[
                ['IBAN novo', <span className="tabular">{formatIban(req.iban)}</span>],
                ['Comprovativo', req.proofName],
              ]}
            />
            <p className="text-muted">Confira se o IBAN escrito bate com o comprovativo: se estiver errado, o dinheiro vai para outra pessoa.</p>
            {isAdmin && (
              <>
                <Input placeholder="Nota (obrigatória para recusar)" value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="danger" loading={decide.isPending && decide.variables === false} onClick={() => decide.mutate(false)}>
                    Recusar
                  </Button>
                  <Button variant="success" loading={decide.isPending && decide.variables === true} onClick={() => decide.mutate(true)}>
                    Aprovar IBAN
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
        {req?.status === 'REJECTED' && <Notice tone="neutral">Último IBAN novo recusado{req.note ? `: ${req.note}` : '.'}</Notice>}
        {agency && (
          <div className="space-y-2 border-t border-line pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-14 shrink-0 text-[11px] font-semibold text-muted uppercase">Plano</span>
              {canPay && plans.data ? (
                <span className="w-56">
                  <ComboBox
                    ariaLabel="Plano"
                    allowEmpty={false}
                    selectOnly
                    value={plan?.id ?? ''}
                    onChange={(v) => v && v !== plan?.id && setPlan.mutate(v)}
                    options={plans.data
                      .filter((p) => !p.archived || p.id === plan?.id)
                      .map((p) => ({ value: p.id, label: `${p.name} · ${money(p.pricePerVehicle)}/carro`, hint: p.archived ? 'arquivado' : undefined }))}
                  />
                </span>
              ) : (
                <span>{plan ? `${plan.name} · ${money(plan.pricePerVehicle)} por carro e por mês` : '—'}</span>
              )}
            </div>
            <p className="text-muted">
              Pagamentos pela Via Media: {o.servicePackage === 'PLATFORM_ONLY' ? 'não' : 'sim'} · Ficheiro XML: {o.paymentFile ? 'sim' : 'não'}. Vêm do plano;
              os planos mudam-se em{' '}
              <Link to="/admin/plans" className="font-semibold text-electric">
                Planos
              </Link>
              .
            </p>
          </div>
        )}
        {o.type === 'FLEET' && (
          <p className="border-t border-line pt-3 text-graphite">Controlo de repasses aos motoristas: {o.payoutTracking ? 'ligado' : 'desligado'}.</p>
        )}
      </CardBody>
    </Card>
  )
}

function DataCard({ o, isAdmin }: { o: Organization; isAdmin: boolean }) {
  const { f, errors, setErrors, save, put, dirty, fixed } = useDataCard({ o })
  return (
    <Card>
      <CardHeader
        title="Dados"
        actions={
          isAdmin && (
            <Button
              size="sm"
              disabled={!dirty}
              loading={save.isPending}
              onClick={() => save.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}
            >
              Guardar
            </Button>
          )
        }
      />
      <CardBody className="space-y-4">
        {isAdmin ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome" error={errors.name} required>
              <Input value={f.name} onChange={(e) => put('name')(e.target.value)} />
            </Field>
            <Field label="E-mail" error={errors.email} required>
              <Input type="email" value={f.email} onChange={(e) => put('email')(e.target.value)} />
            </Field>
            <Field label="Morada" error={errors.address}>
              <Input value={f.address} onChange={(e) => put('address')(e.target.value)} />
            </Field>
            <PostalCodeField label="Código postal" value={f.postalCode} onChange={put('postalCode')} error={errors.postalCode} />
          </div>
        ) : (
          <KeyValues
            items={[
              ['Nome', o.name],
              ['E-mail', o.email],
              ['Morada', [o.address, o.postalCode].filter(Boolean).join(', ') || '—'],
            ]}
          />
        )}
        <KeyValues items={fixed} />
      </CardBody>
    </Card>
  )
}

function AccessLevels() {
  return (
    <Notice tone="blue" title="Níveis de acesso da equipa">
      <ul className="mt-1 space-y-1">
        {TEAM_ACCESS.map(([r, description]) => (
          <li key={r}>
            <strong>{ROLE[r]}:</strong> {description}
          </li>
        ))}
      </ul>
      <p className="mt-2">Cada pessoa pode ter um ou vários. Escolhem-se em Nova conta e mudam-se em Editar.</p>
    </Notice>
  )
}

function StatusModal({ target, onClose }: { target: { user: AdminUser; status: User['status'] } | null; onClose: () => void }) {
  const { reason, setReason, close, act } = useStatusModal({ target, onClose })
  return (
    <Modal
      open={!!target}
      onClose={close}
      title={target ? `${{ ACTIVE: 'Reativar', SUSPENDED: 'Suspender', BLOCKED: 'Bloquear', CLOSED: 'Encerrar' }[target.status]} ${target.user.name}` : ''}
      footer={
        <Button variant={target?.status === 'ACTIVE' ? 'primary' : 'danger'} loading={act.isPending} onClick={() => act.mutate(undefined)}>
          Confirmar
        </Button>
      }
    >
      <Field label="Motivo (fica na auditoria e é mostrado ao utilizador)">
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Modal>
  )
}

function EditUserModal({
  user: u,
  self,
  onClose,
  onStatus,
  onAlert,
}: {
  user: AdminUser
  self: boolean
  onClose: () => void
  onStatus: (status: User['status']) => void
  /** Contas de clientes e parceiros: alerta de suspensão ou bloqueio, com a mensagem e o registo. */ onAlert?: (kind: AccountAlertKind) => void
}) {
  const { team, f, errors, setErrors, save, put, toggle } = useEditUserModal({ user: u, self, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      title={`Editar ${u.name}`}
      subtitle={u.orgName}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={save.isPending} onClick={() => save.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}>
            Guardar
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Nome" error={errors.name} required>
          <Input value={f.name} onChange={(e) => put('name')(e.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="E-mail" error={errors.email} hint="É com ele que a pessoa entra." required>
            <Input type="email" value={f.email} onChange={(e) => put('email')(e.target.value)} />
          </Field>
          <PhoneField label="Telefone" value={f.phone} onChange={put('phone')} error={errors.phone} required />
        </div>
        {team ? (
          <Field label="Níveis de acesso" error={errors.roles} hint={self ? 'Não pode tirar a si próprio o acesso de administração.' : undefined} required>
            <div className="space-y-2">
              {TEAM_ACCESS.map(([r, description]) => (
                <Checkbox
                  key={r}
                  checked={f.roles.includes(r)}
                  onChange={(on) => (self && r === 'PLATFORM_ADMIN' && !on ? undefined : toggle(r, on))}
                  label={ROLE[r]}
                  description={description}
                />
              ))}
            </div>
          </Field>
        ) : (
          <Notice tone="neutral">O tipo de conta não muda aqui. Os dados da conta e o IBAN estão na própria ficha.</Notice>
        )}
        {!self && (
          <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-line p-3">
            <span className="mr-auto text-[13px] text-graphite">
              Estado da pessoa: <Badge tone={PERSON[u.status][1]}>{PERSON[u.status][0]}</Badge>
            </span>
            {u.status === 'ACTIVE' ? (
              <>
                {onAlert && (
                  <Button size="sm" variant="secondary" icon={<TriangleAlert className="size-3.5" />} onClick={() => onAlert('WARNING')}>
                    Enviar alerta
                  </Button>
                )}
                <Button size="sm" variant="danger" icon={<Ban className="size-3.5" />} onClick={() => (onAlert ? onAlert('BLOCK') : onStatus('BLOCKED'))}>
                  Bloquear
                </Button>
              </>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => onStatus('ACTIVE')}>
                Reativar
              </Button>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
