import { ClearFilters, FilterSelect, HowItWorks, ListToolbar, NoResults, SearchBox, useParamState, useSearch } from '@/components/common/listTools'
import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AccountAlert, AccountAlertKind } from '@/shared/api/types'
import { date, dateTime, ORG_TYPE, ROLE } from '@/shared/lib/format'
import { useAction, confirmAction } from '@/shared/ui/feedback'
import { Choice, ComboBox } from '@/shared/ui/inputs'
import { Badge, Button, Card, Empty, Field, Input, KeyValues, Loading, Modal, Notice, Table, Td, Textarea, Th } from '@/shared/ui/kit'
import { useQuery } from '@tanstack/react-query'
import { Ban, Eye, EyeOff, FilePen, ShieldAlert, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'

export const USERS = [...qk.admin, 'users']

export const INVALIDATE = [qk.alerts, qk.admin, qk.notifications]

export const TEAM = ['PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE']

export const ALERT_KIND: Record<AccountAlertKind, string> = { WARNING: 'Alerta de suspensão', BLOCK: 'Bloqueio definitivo' }

export const ALERT_TEMPLATES: Record<AccountAlertKind, string> = {
  WARNING:
    'Olá {nome},\n\nA conta {conta} não está a cumprir as regras da Via Media: {motivo}.\n\nTem até {prazo} para corrigir. Se a situação se mantiver, a conta pode ser bloqueada.\n\nSe não concorda, pode recorrer desta decisão na plataforma.\n\nEquipa Via Media',
  BLOCK:
    'Olá {nome},\n\nA conta {conta} foi bloqueada: {motivo}.\n\nContinua a poder entrar para ver o histórico e os pagamentos pendentes, que são pagos normalmente. Não pode entrar em campanhas novas.\n\nSe não concorda, pode recorrer desta decisão na plataforma.\n\nEquipa Via Media',
}

export function fillTemplate(t: string, v: { nome: string; conta: string; motivo: string; prazo: string }) {
  return t.replace(/\{(nome|conta|motivo|prazo)\}/g, (_, k: keyof typeof v) => v[k] || `{${k}}`)
}

export const TEMPLATES = [...qk.alerts, 'templates']

export function useTemplates() {
  const q = useQuery({ queryKey: TEMPLATES, queryFn: endpoints.alertTemplates })
  return q.data ?? ALERT_TEMPLATES
}

export const VARS: [string, string][] = [
  ['{nome}', 'o primeiro nome da pessoa'],
  ['{conta}', 'o nome da conta'],
  ['{motivo}', 'o motivo escrito ao enviar'],
  ['{prazo}', 'a data limite para corrigir (só no alerta)'],
]

export function TemplatesModal({ onClose }: { onClose: () => void }) {
  const current = useTemplates()
  const [t, setT] = useState<Record<AccountAlertKind, string>>(current)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(() => endpoints.saveAlertTemplates(t), {
    success: 'Modelos guardados: valem para os próximos envios',
    invalidate: [TEMPLATES],
    onSuccess: onClose,
  })
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title="Modelos de mensagem"
      subtitle="O texto que segue para a pessoa ao enviar um alerta ou um bloqueio. Ao enviar, ainda se pode ajustar caso a caso."
      footer={
        <>
          <Button variant="ghost" onClick={() => setT(ALERT_TEMPLATES)}>
            Repor os textos de base
          </Button>
          <Button loading={save.isPending} onClick={() => save.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}>
            Guardar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Notice tone="neutral" title="Variáveis">
          <ul className="mt-1 space-y-0.5">
            {VARS.map(([v, d]) => (
              <li key={v}>
                <code className="font-semibold text-navy">{v}</code>: {d}
              </li>
            ))}
          </ul>
        </Notice>
        {(['WARNING', 'BLOCK'] as const).map((k) => (
          <Field key={k} label={ALERT_KIND[k]} error={errors[k]} required>
            <Textarea rows={8} value={t[k]} onChange={(e) => setT((x) => ({ ...x, [k]: e.target.value }))} />
          </Field>
        ))}
      </div>
    </Modal>
  )
}

export const in15days = () => new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10)

export type Who = { id: string; name: string; orgName: string; role: string; status: string; group: Group; email: string }

export type Group = 'DRIVER' | 'FLEET' | 'AGENCY' | 'BRAND' | 'INSTALLER'

export const GROUP_LABEL: Record<Group | '', string> = {
  '': 'Todos',
  DRIVER: 'Motoristas',
  FLEET: 'Frotas',
  AGENCY: 'Agências',
  BRAND: 'Marcas',
  INSTALLER: 'Instaladores',
}

export const groupOf = (roles: string[]): Group =>
  roles.some((r) => r === 'FLEET_DRIVER' || r === 'INDEPENDENT_DRIVER')
    ? 'DRIVER'
    : roles.includes('FLEET_MANAGER')
      ? 'FLEET'
      : roles.some((r) => r.startsWith('AGENCY'))
        ? 'AGENCY'
        : roles.includes('ADVERTISER_USER')
          ? 'BRAND'
          : 'INSTALLER'

export function SendAlertModal({
  userId,
  kind: startKind = 'WARNING',
  reason: startReason = '',
  onClose,
}: {
  userId?: string
  kind?: AccountAlertKind
  /** Motivo já preenchido (por exemplo, ao bloquear quem estava em alerta). */ reason?: string
  onClose: () => void
}) {
  const users = useQuery({ queryKey: USERS, queryFn: endpoints.users })
  const people: Who[] = useMemo(
    () =>
      (users.data ?? [])
        .filter((u) => !u.roles.some((r) => TEAM.includes(r)))
        .map((u) => ({ id: u.id, name: u.name, orgName: u.orgName, role: ROLE[u.roles[0]], status: u.status, group: groupOf(u.roles), email: u.email }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt')),
    [users.data],
  )
  const templates = useTemplates()
  const [who, setWho] = useState(userId ?? '')
  const [group, setGroup] = useState<Group | ''>('')
  const [kind, setKind] = useState<AccountAlertKind>(startKind)
  const [reason, setReason] = useState(startReason)
  const [deadline, setDeadline] = useState(in15days())
  const [text, setText] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const person = people.find((p) => p.id === who)
  const filled = fillTemplate(templates[kind], {
    nome: person?.name.split(' ')[0] ?? '',
    conta: person?.orgName ?? '',
    motivo: reason.trim(),
    prazo: deadline ? date(deadline) : '',
  })
  const message = text ?? filled
  const send = useAction(
    () => endpoints.sendAccountAlert({ userId: who, kind, reason: reason.trim(), message, deadline: kind === 'WARNING' ? deadline : null }),
    {
      success: (a) => (a.kind === 'BLOCK' ? `${a.userName}: conta bloqueada e avisada` : `Alerta enviado a ${a.userName}`),
      invalidate: [...INVALIDATE, USERS],
      onSuccess: onClose,
    },
  )
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={kind === 'BLOCK' ? 'Bloquear conta' : 'Enviar alerta de suspensão'}
      subtitle="A pessoa recebe a notificação e vê o aviso ao entrar. Fica registado, com a data em que o abriu."
      footer={
        <Button
          variant={kind === 'BLOCK' ? 'danger' : 'primary'}
          icon={kind === 'BLOCK' ? <Ban className="size-4" /> : <TriangleAlert className="size-4" />}
          disabled={!who}
          loading={send.isPending}
          onClick={async () =>
            (kind !== 'BLOCK' ||
              (await confirmAction({
                title: `Bloquear ${person?.name}?`,
                body: 'A pessoa deixa de poder trabalhar na plataforma.',
                confirmLabel: 'Bloquear',
                danger: true,
              }))) &&
            send.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })
          }
        >
          {kind === 'BLOCK' ? 'Bloquear e avisar' : 'Enviar alerta'}
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Pessoa" required hint="Escolha o tipo de conta e escreva o nome da pessoa, da conta ou o e-mail.">
          <Choice
            size="sm"
            className="mb-2 flex-wrap"
            value={group}
            onChange={(g) => {
              setGroup(g)
              if (person && g && person.group !== g) setWho('')
            }}
            options={(Object.keys(GROUP_LABEL) as (Group | '')[])
              .filter((g) => !g || people.some((p) => p.group === g))
              .map((g) => ({ value: g, label: GROUP_LABEL[g] }))}
          />
          <ComboBox
            ariaLabel="Pessoa"
            placeholder={users.isLoading ? 'A carregar…' : `Escreva o nome (${GROUP_LABEL[group].toLowerCase()})`}
            value={who}
            onChange={setWho}
            matchHint
            options={people
              .filter((p) => !group || p.group === group)
              .map((p) => ({
                value: p.id,
                label: p.name,
                hint: `${p.orgName === p.name ? p.email : p.orgName} · ${p.role}${p.status === 'BLOCKED' ? ' · bloqueada' : ''}`,
              }))}
          />
        </Field>
        <Field label="Modelo">
          <Choice
            value={kind}
            onChange={(k) => {
              setKind(k)
              setText(null)
            }}
            options={[
              { value: 'WARNING', label: 'Alerta de suspensão' },
              { value: 'BLOCK', label: 'Bloqueio definitivo' },
            ]}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <Field label="Motivo" error={errors.reason} hint="Curto: aparece nas listas e na notificação." required>
            <Input value={reason} onChange={(e) => (setReason(e.target.value), setText(null))} placeholder="Ex.: duas desistências sem justificação" />
          </Field>
          {kind === 'WARNING' && (
            <Field label="Prazo para corrigir" error={errors.deadline} required>
              <Input type="date" value={deadline} onChange={(e) => (setDeadline(e.target.value), setText(null))} />
            </Field>
          )}
        </div>
        <Field label="Mensagem" error={errors.message} hint={text === null ? 'Preenchida a partir do modelo. Pode ajustar o texto.' : 'Texto ajustado à mão.'}>
          <Textarea rows={9} value={message} onChange={(e) => setText(e.target.value)} />
        </Field>
        {kind === 'BLOCK' && (
          <Notice tone="red">
            Com a conta bloqueada, a pessoa só entra para ver o histórico e os pagamentos pendentes, e para recorrer. Os alertas em vigor fecham.
          </Notice>
        )}
      </div>
    </Modal>
  )
}

export const stateOf = (a: AccountAlert): [string, 'amber' | 'red' | 'green' | 'neutral' | 'blue'] =>
  a.appeal?.status === 'PENDING'
    ? ['Recurso por analisar', 'blue']
    : a.active
      ? a.kind === 'BLOCK'
        ? ['Bloqueada', 'red']
        : ['Em vigor', 'amber']
      : ['Encerrado', 'neutral']

export function AlertsPanel() {
  const { data = [], isLoading } = useQuery({ queryKey: qk.alerts, queryFn: endpoints.accountAlerts })
  const search = useSearch()
  const [kind, setKind] = useParamState<AccountAlertKind>('tipo')
  const [state, setState] = useParamState<'ACTIVE' | 'APPEAL' | 'CLOSED'>('estado')
  const [sending, setSending] = useState<AccountAlertKind | null>(null)
  const [editingTemplates, setEditingTemplates] = useState(false)
  const [open, setOpen] = useState<AccountAlert | null>(null)
  const [blocking, setBlocking] = useState<AccountAlert | null>(null)
  const st = (a: AccountAlert) => (a.appeal?.status === 'PENDING' ? 'APPEAL' : a.active ? 'ACTIVE' : 'CLOSED')
  const found = data.filter((a) => search.match(a.userName, a.orgName, a.reason, a.userEmail))
  const list = found.filter((a) => (!kind || a.kind === kind) && (!state || st(a) === state))
  const clear = () => {
    search.setQ('')
    setKind('')
    setState('')
  }
  return (
    <>
      {/* As ações numa linha própria, por cima da lista: a barra de filtros fica só com os filtros. */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-muted">Avise ou bloqueie quem não cumpre as regras. Tudo fica registado aqui.</p>
        <span className="flex flex-wrap gap-2">
          <Button variant="ghost" icon={<FilePen className="size-4" />} onClick={() => setEditingTemplates(true)}>
            Modelos de mensagem
          </Button>
          <Button variant="secondary" icon={<TriangleAlert className="size-4" />} onClick={() => setSending('WARNING')}>
            Enviar alerta
          </Button>
          <Button variant="danger" icon={<Ban className="size-4" />} onClick={() => setSending('BLOCK')}>
            Bloquear conta
          </Button>
        </span>
      </div>
      <HowItWorks>
        <p>
          <strong>Alerta de suspensão:</strong> a pessoa continua a trabalhar, mas vê um aviso grande ao entrar (e uma janela da primeira vez) com o motivo e o
          prazo para corrigir.
        </p>
        <p>
          <strong>Bloqueio definitivo:</strong> a pessoa entra só para ver o histórico e os pagamentos pendentes, e não entra em campanhas novas.
        </p>
        <p>Nos dois casos, a pessoa recebe a notificação, pode recorrer da decisão e fica registado quando abriu o aviso.</p>
      </HowItWorks>
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Pessoa, conta ou motivo" />
        <FilterSelect
          label="Tipo"
          all="Todos os tipos"
          value={kind}
          onChange={setKind}
          options={(['WARNING', 'BLOCK'] as const).map((k) => ({
            value: k,
            label: ALERT_KIND[k],
            count: found.filter((a) => a.kind === k && (!state || st(a) === state)).length,
          }))}
        />
        <FilterSelect
          label="Estado"
          all="Todos os estados"
          value={state}
          onChange={setState}
          options={[
            { value: 'APPEAL', label: 'Recurso por analisar', count: found.filter((a) => st(a) === 'APPEAL' && (!kind || a.kind === kind)).length },
            { value: 'ACTIVE', label: 'Em vigor', count: found.filter((a) => st(a) === 'ACTIVE' && (!kind || a.kind === kind)).length },
            { value: 'CLOSED', label: 'Encerrados', count: found.filter((a) => st(a) === 'CLOSED' && (!kind || a.kind === kind)).length },
          ]}
        />
        <ClearFilters show={search.active || !!kind || !!state} onClear={clear} />
      </ListToolbar>
      <Card>
        {isLoading ? (
          <Loading />
        ) : !data.length ? (
          <Empty title="Sem alertas nem bloqueios" icon={<ShieldAlert className="size-5" />}>
            Quando alguém não cumprir as regras, envie um alerta com o prazo para corrigir ou bloqueie a conta.
          </Empty>
        ) : !list.length ? (
          <NoResults card={false} onClear={clear} />
        ) : (
          <Table className="[&_table]:min-w-[820px]">
            <thead>
              <tr>
                <Th>Pessoa</Th>
                <Th>Tipo e motivo</Th>
                <Th>Enviado</Th>
                <Th>Visto</Th>
                <Th>Estado</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.map((a) => {
                const [label, tone] = stateOf(a)
                return (
                  <tr key={a.id} className="cursor-pointer hover:bg-surface" onClick={() => setOpen(a)}>
                    <Td className="font-semibold">
                      {a.userName}
                      <span className="block text-[12px] font-normal text-muted">
                        {a.orgName} · {ORG_TYPE[a.orgType]}
                      </span>
                    </Td>
                    <Td className="text-[13px]">
                      <Badge tone={a.kind === 'BLOCK' ? 'red' : 'amber'}>{ALERT_KIND[a.kind]}</Badge>
                      <span className="mt-1 block max-w-[280px] text-graphite">{a.reason}</span>
                    </Td>
                    <Td className="text-[13px]">
                      {dateTime(a.sentAt)}
                      {a.deadline && <span className="block text-[12px] text-muted">Prazo: {date(a.deadline)}</span>}
                    </Td>
                    <Td className="text-[13px]">
                      {a.seenAt ? (
                        <span className="inline-flex items-center gap-1 text-green-700">
                          <Eye className="size-3.5" /> {dateTime(a.seenAt)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-muted">
                          <EyeOff className="size-3.5" /> Ainda não
                        </span>
                      )}
                    </Td>
                    <Td>
                      <Badge tone={tone}>{label}</Badge>
                    </Td>
                    <Td className="text-right">
                      <Button size="sm" variant={a.appeal?.status === 'PENDING' ? 'primary' : 'secondary'} onClick={() => setOpen(a)}>
                        {a.appeal?.status === 'PENDING' ? 'Analisar' : 'Ver'}
                      </Button>
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>
      {editingTemplates && <TemplatesModal onClose={() => setEditingTemplates(false)} />}
      {sending && <SendAlertModal kind={sending} onClose={() => setSending(null)} />}
      {blocking && (
        <SendAlertModal userId={blocking.userId} kind="BLOCK" reason={`Não corrigiu dentro do prazo: ${blocking.reason}`} onClose={() => setBlocking(null)} />
      )}
      {open && (
        <AlertModal
          key={open.id}
          a={data.find((x) => x.id === open.id) ?? open}
          onClose={() => setOpen(null)}
          onBlock={(a) => {
            setOpen(null)
            setBlocking(a)
          }}
        />
      )}
    </>
  )
}

export function AlertModal({ a, onClose, onBlock }: { a: AccountAlert; onClose: () => void; onBlock: (a: AccountAlert) => void }) {
  const [answer, setAnswer] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const decide = useAction((accept: boolean) => endpoints.decideAppeal(a.id, accept, answer.trim()), {
    success: (x) => (x.appeal?.status === 'ACCEPTED' ? 'Recurso aceite: a pessoa foi avisada' : 'Recurso recusado: a pessoa foi avisada'),
    invalidate: [...INVALIDATE, USERS],
    onSuccess: onClose,
  })
  const closeIt = useAction(() => endpoints.closeAccountAlert(a.id, answer.trim() || undefined), {
    success: a.kind === 'BLOCK' ? 'Conta desbloqueada: a pessoa foi avisada' : 'Alerta retirado: a pessoa foi avisada',
    invalidate: [...INVALIDATE, USERS],
    onSuccess: onClose,
  })
  const pendingAppeal = a.appeal?.status === 'PENDING'
  const [label, tone] = stateOf(a)
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={`${ALERT_KIND[a.kind]} · ${a.userName}`}
      subtitle={`${a.orgName} · ${a.userEmail}`}
      footer={
        pendingAppeal ? (
          <>
            <Button
              variant="danger"
              loading={decide.isPending && decide.variables === false}
              onClick={() => decide.mutate(false, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}
            >
              Recusar recurso
            </Button>
            <Button
              variant="success"
              loading={decide.isPending && decide.variables === true}
              onClick={() => decide.mutate(true, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}
            >
              {a.kind === 'BLOCK' ? 'Aceitar e desbloquear' : 'Aceitar e retirar o alerta'}
            </Button>
          </>
        ) : a.active ? (
          <>
            {/* Quem está em alerta e não corrigiu: bloquear daqui, com o motivo do alerta já preenchido. */}
            {a.kind === 'WARNING' && (
              <Button variant="danger" icon={<Ban className="size-4" />} onClick={() => onBlock(a)}>
                Bloquear conta
              </Button>
            )}
            <Button variant="secondary" loading={closeIt.isPending} onClick={() => closeIt.mutate(undefined)}>
              {a.kind === 'BLOCK' ? 'Desbloquear conta' : 'Retirar alerta'}
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Fechar
          </Button>
        )
      }
    >
      <div className="space-y-4 text-[13px]">
        <KeyValues
          items={[
            ['Estado', <Badge tone={tone}>{label}</Badge>],
            ['Motivo', a.reason],
            ['Enviado', `${dateTime(a.sentAt)} por ${a.sentBy}`],
            ['Visto pela pessoa', a.seenAt ? dateTime(a.seenAt) : 'Ainda não abriu o aviso'],
            ...(a.deadline ? ([['Prazo para corrigir', date(a.deadline)]] as [string, string][]) : []),
            ...(a.closedAt ? ([['Encerrado', `${dateTime(a.closedAt)} · ${a.closedNote ?? ''}`]] as [string, string][]) : []),
          ]}
        />
        <div>
          <p className="mb-1 text-[12px] font-semibold tracking-wide text-muted uppercase">Mensagem enviada</p>
          <p className="rounded-[10px] bg-surface p-3 whitespace-pre-line">{a.message}</p>
        </div>
        {a.appeal && (
          <div>
            <p className="mb-1 text-[12px] font-semibold tracking-wide text-muted uppercase">Recurso da pessoa · {dateTime(a.appeal.at)}</p>
            <p className="rounded-[10px] border border-electric-100 bg-electric-50 p-3 whitespace-pre-line">{a.appeal.text}</p>
            {a.appeal.answer && (
              <p className="mt-2 text-graphite">
                <strong>{a.appeal.status === 'ACCEPTED' ? 'Aceite' : 'Recusado'}</strong> por {a.appeal.decidedBy} em {dateTime(a.appeal.decidedAt)}:{' '}
                {a.appeal.answer}
              </p>
            )}
          </div>
        )}
        {(pendingAppeal || a.active) && (
          <Field label={pendingAppeal ? 'Resposta para a pessoa' : 'Nota para a pessoa (opcional)'} error={errors.answer} required={pendingAppeal}>
            <Textarea
              rows={3}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder={pendingAppeal ? 'Explique a decisão.' : 'Ex.: situação corrigida.'}
            />
          </Field>
        )}
      </div>
    </Modal>
  )
}
