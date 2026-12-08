import { ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { ApiError } from '@/shared/api/client'
import type { Perms } from '@/shared/api/types'
import { dateTime } from '@/shared/lib/format'
import { AREAS, LEVEL_LABEL, samePerms } from '@/shared/lib/teamAccess'
import { toast, confirmAction } from '@/shared/ui/feedback'
import { ComboBox, PhoneField } from '@/shared/ui/inputs'
import { Badge, Button, Card, CardHeader, cn, Empty, Field, Input, Loading, Modal, Notice, PageHeader, Table, Tabs, Td, Th } from '@/shared/ui/kit'
import { Ban, ChevronDown, Link2, Mail, Pencil, Plus, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react'
import {
  PERSON,
  summary,
  TEAM,
  useAccessModal,
  useInviteModal,
  usePermissionGrid,
  useRoleAndPerms,
  useRoleModal,
  useTeamPage,
  type RoleRow,
  type TeamUser,
} from './container'
import './style.css'

export function PermissionGrid({
  value,
  onChange,
  readOnly,
  compareTo,
}: {
  value: Perms
  onChange?: (p: Perms) => void
  readOnly?: boolean
  /** Assinala o que difere do cargo. */ compareTo?: Perms
}) {
  const { set, allView } = usePermissionGrid({ value, onChange })
  return (
    <div className="overflow-x-auto rounded-[10px] border border-line">
      <table className="w-full min-w-[520px] text-[13px]">
        <thead className="bg-surface text-[12px] text-muted">
          <tr>
            <th className="px-3 py-2 text-left font-semibold">Área</th>
            <th className="w-24 px-2 py-2 text-center font-semibold">
              Consultar
              {!readOnly && (
                <button
                  type="button"
                  className="block w-full text-[11px] font-semibold text-electric"
                  onClick={() =>
                    onChange?.(Object.fromEntries(AREAS.map((a) => [a.key, allView ? 'none' : value[a.key] === 'none' ? 'view' : value[a.key]])) as Perms)
                  }
                >
                  {allView ? 'Nenhuma' : 'Todas'}
                </button>
              )}
            </th>
            <th className="w-24 px-2 py-2 text-center font-semibold">Gerir</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {AREAS.map((a) => {
            const lv = value[a.key]
            const changed = compareTo && compareTo[a.key] !== lv
            return (
              <tr key={a.key} className={cn(changed && 'bg-amber-50')}>
                <td className="px-3 py-2">
                  <span className="font-semibold text-navy">{a.label}</span>
                  {changed && <span className="ml-1.5 text-[11px] font-semibold text-amber-700">ajustado</span>}
                  {a.manage && <span className="block text-[12px] text-muted">Gerir: {a.manage}</span>}
                </td>
                <td className="px-2 py-2 text-center">
                  <input
                    type="checkbox"
                    aria-label={`Consultar ${a.label}`}
                    className="size-4 accent-[#0876f3]"
                    disabled={readOnly}
                    checked={lv !== 'none'}
                    onChange={(e) => set(a.key, e.target.checked ? 'view' : 'none')}
                  />
                </td>
                <td className="px-2 py-2 text-center">
                  {a.manage ? (
                    <input
                      type="checkbox"
                      aria-label={`Gerir ${a.label}`}
                      className="size-4 accent-[#0876f3]"
                      disabled={readOnly}
                      checked={lv === 'manage'}
                      onChange={(e) => set(a.key, e.target.checked ? 'manage' : 'view')}
                    />
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function RoleAndPerms({
  roles,
  roleId,
  perms,
  onRole,
  onPerms,
  error,
}: {
  roles: RoleRow[]
  roleId: string
  perms: Perms | null
  onRole: (id: string) => void
  onPerms: (p: Perms | null) => void
  error?: string
}) {
  const { role, open, setOpen, current, custom } = useRoleAndPerms({ roles, roleId, perms })
  return (
    <div className="space-y-2">
      <Field label="Cargo" required hint={role?.description}>
        <ComboBox
          ariaLabel="Cargo"
          allowEmpty={false}
          value={roleId}
          onChange={(id) => {
            onRole(id)
            onPerms(null)
          }}
          options={roles.map((r) => ({ value: r.id, label: r.name, hint: r.builtIn ? 'de base' : 'criado pela Via Media' }))}
        />
      </Field>
      <button type="button" className="flex items-center gap-1.5 text-[13px] font-semibold text-electric" onClick={() => setOpen((o) => !o)}>
        <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
        Permissões {custom ? <Badge tone="amber">Personalizado</Badge> : <span className="font-normal text-muted">(as do cargo)</span>}
      </button>
      {open && (
        <>
          <PermissionGrid value={current} compareTo={role?.perms} onChange={(p) => onPerms(role && samePerms(p, role.perms) ? null : p)} />
          {custom && (
            <Button size="sm" variant="ghost" onClick={() => onPerms(null)}>
              Voltar às permissões do cargo
            </Button>
          )}
        </>
      )}
      {error && <p className="text-[13px] font-semibold text-red-700">{error}</p>}
    </div>
  )
}

function InviteModal({ roles, onClose }: { roles: RoleRow[]; onClose: () => void }) {
  const { f, roleId, setRoleId, perms, setPerms, errors, setErrors, create, put } = useInviteModal({ roles, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title="Convidar pessoa da equipa"
      subtitle="A pessoa recebe um link por e-mail, válido 7 dias, para definir a senha."
      footer={
        <Button
          icon={<Mail className="size-4" />}
          loading={create.isPending}
          onClick={() => create.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}
        >
          Criar e enviar link
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Nome" error={errors.name} required>
          <Input value={f.name} onChange={(e) => put('name')(e.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="E-mail" error={errors.email} hint="Recebe o link de ativação." required>
            <Input type="email" value={f.email} onChange={(e) => put('email')(e.target.value)} placeholder="nome@viamedia.pt" />
          </Field>
          <PhoneField label="Telefone" value={f.phone} onChange={put('phone')} error={errors.phone} required />
        </div>
        <RoleAndPerms roles={roles} roleId={roleId} perms={perms} onRole={setRoleId} onPerms={setPerms} error={errors.perms ?? errors.roles} />
      </div>
    </Modal>
  )
}

function AccessModal({ u, roles, self, onClose }: { u: TeamUser; roles: RoleRow[]; self: boolean; onClose: () => void }) {
  const { roleId, setRoleId, perms, setPerms, errors, setErrors, save, status } = useAccessModal({ u, roles, self, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={u.name}
      subtitle={`${u.email} · ${u.phone}`}
      footer={
        <>
          {!self &&
            (u.status === 'ACTIVE' ? (
              <Button
                variant="danger"
                icon={<Ban className="size-4" />}
                loading={status.isPending}
                onClick={async () =>
                  (await confirmAction({ title: `Bloquear o acesso de ${u.name} ao painel?`, confirmLabel: 'Bloquear acesso', danger: true })) &&
                  status.mutate('BLOCKED')
                }
              >
                Bloquear acesso
              </Button>
            ) : (
              <Button variant="secondary" loading={status.isPending} onClick={() => status.mutate('ACTIVE')}>
                Reativar acesso
              </Button>
            ))}
          <Button loading={save.isPending} onClick={() => save.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}>
            Guardar
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {self && <Notice tone="neutral">É a sua conta: não pode tirar a si próprio a gestão da Equipa.</Notice>}
        <RoleAndPerms roles={roles} roleId={roleId} perms={perms} onRole={setRoleId} onPerms={setPerms} error={errors.perms} />
      </div>
    </Modal>
  )
}

function RoleModal({ role, onClose }: { role: RoleRow | null; onClose: () => void }) {
  const { name, setName, description, setDescription, perms, setPerms, errors, setErrors, save, remove } = useRoleModal({ role, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={role ? `Cargo ${role.name}` : 'Novo cargo'}
      subtitle={role?.builtIn ? 'Cargo de base: pode ajustar as permissões, mas não apagá-lo.' : 'Um conjunto de permissões para dar a várias pessoas.'}
      footer={
        <>
          {role && !role.builtIn && (
            <Button
              variant="danger"
              icon={<Trash2 className="size-4" />}
              loading={remove.isPending}
              disabled={role.people > 0}
              onClick={async () =>
                (await confirmAction({ title: `Apagar o cargo ${role.name}?`, confirmLabel: 'Apagar', danger: true })) && remove.mutate(undefined)
              }
            >
              Apagar
            </Button>
          )}
          <Button loading={save.isPending} onClick={() => save.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}>
            {role ? 'Guardar' : 'Criar cargo'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
          <Field label="Nome" error={errors.name} required>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Apoio a motoristas" />
          </Field>
          <Field label="Descrição">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="O que esta pessoa faz no painel" />
          </Field>
        </div>
        {role && role.people > 0 && (
          <Notice tone="neutral">
            {role.people === 1 ? 'Uma pessoa tem' : `${role.people} pessoas têm`} este cargo: as mudanças valem para elas, exceto para quem tem permissões
            ajustadas.
          </Notice>
        )}
        <PermissionGrid value={perms} onChange={setPerms} />
        {errors.perms && <p className="text-[13px] font-semibold text-red-700">{errors.perms}</p>}
      </div>
    </Modal>
  )
}

export default function TeamPage() {
  const { me, tab, setTab, users, roles, invites, cancel, inviting, setInviting, editing, setEditing, role, setRole, search } = useTeamPage()
  if (users.isLoading || roles.isLoading) return <Loading />
  const roleList = roles.data ?? []
  const roleName = (u: TeamUser) => roleList.find((r) => r.id === u.teamRoleId)?.name ?? 'Sem cargo'
  const people = (users.data ?? [])
    .filter((u) => u.roles.some((r) => TEAM.includes(r)))
    .filter((u) => search.match(u.name, u.email, roleName(u)))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt'))
  const pending = (invites.data ?? []).filter((i) => i.kind === 'TEAM' && i.status === 'PENDING')
  return (
    <>
      <PageHeader
        title="Equipa"
        subtitle="Quem trabalha no painel da Via Media, com o cargo e as permissões de cada pessoa."
        actions={
          tab === 'people' ? (
            <Button icon={<UserPlus className="size-4" />} onClick={() => setInviting(true)}>
              Convidar pessoa
            </Button>
          ) : (
            <Button icon={<Plus className="size-4" />} onClick={() => setRole('new')}>
              Novo cargo
            </Button>
          )
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'people', label: 'Pessoas', count: people.length },
          { id: 'roles', label: 'Cargos', count: roleList.length },
        ]}
      />
      {tab === 'people' ? (
        <>
          <ListToolbar>
            <SearchBox value={search.q} onChange={search.setQ} placeholder="Nome, e-mail ou cargo" />
          </ListToolbar>
          <Card className="mb-5">
            {people.length ? (
              <Table className="[&_table]:min-w-[700px]">
                <thead>
                  <tr>
                    <Th>Pessoa</Th>
                    <Th>Cargo</Th>
                    <Th>Estado</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {people.map((u) => (
                    <tr key={u.id} className="cursor-pointer hover:bg-surface" onClick={() => setEditing(u)}>
                      <Td className="font-semibold">
                        {u.name}
                        {u.id === me?.id && <span className="ml-1.5 text-[12px] font-normal text-muted">(você)</span>}
                        <span className="block text-[12px] font-normal text-muted">
                          {u.email} · {u.phone}
                        </span>
                      </Td>
                      <Td className="text-[13px]">
                        <span className="flex flex-wrap items-center gap-1">
                          <Badge tone="blue">{roleName(u)}</Badge>
                          {u.perms && <Badge tone="amber">Personalizado</Badge>}
                        </span>
                        {u.effectivePerms && <span className="mt-1 block max-w-[360px] text-[12px] text-muted">{summary(u.effectivePerms)}</span>}
                      </Td>
                      <Td>
                        <Badge tone={PERSON[u.status][1]}>{PERSON[u.status][0]}</Badge>
                      </Td>
                      <Td className="text-right">
                        <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(u)}>
                          Editar
                        </Button>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : search.active ? (
              <NoResults card={false} onClear={() => search.setQ('')} />
            ) : (
              <Empty title="Ainda ninguém na equipa" icon={<Users className="size-5" />} />
            )}
          </Card>
          {pending.length > 0 && (
            <Card>
              <CardHeader title="Convites por ativar" subtitle="A pessoa recebeu um link por e-mail para definir a senha. Até lá não entra no painel." />
              <ul className="divide-y divide-line">
                {pending.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[13px]">
                    <span className="min-w-0">
                      <span className="block font-semibold text-navy">{i.name}</span>
                      <span className="text-muted">
                        {i.email} · {roleList.find((r) => r.id === i.teamRoleId)?.name ?? 'Cargo'}
                        {i.perms ? ' (personalizado)' : ''} · link válido até {dateTime(i.expiresAt)}
                      </span>
                    </span>
                    <span className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Link2 className="size-3.5" />}
                        onClick={() => {
                          void navigator.clipboard?.writeText(i.link)
                          toast.success('Link copiado')
                        }}
                      >
                        Copiar link
                      </Button>
                      <Button size="sm" variant="secondary" loading={cancel.isPending && cancel.variables === i.id} onClick={() => cancel.mutate(i.id)}>
                        Cancelar
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      ) : (
        <Card>
          <Table className="[&_table]:min-w-[700px]">
            <thead>
              <tr>
                <Th>Cargo</Th>
                <Th>Permissões</Th>
                <Th className="text-center">Pessoas</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {roleList.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-surface" onClick={() => setRole(r)}>
                  <Td className="font-semibold">
                    <span className="flex items-center gap-1.5">
                      {r.name}
                      {r.builtIn && <ShieldCheck className="size-4 text-electric" aria-label="Cargo de base" />}
                    </span>
                    <span className="block max-w-[260px] text-[12px] font-normal text-muted">{r.description}</span>
                  </Td>
                  <Td className="max-w-[380px] text-[12px] text-graphite">{summary(r.perms) || LEVEL_LABEL.none}</Td>
                  <Td className="text-center">{r.people}</Td>
                  <Td className="text-right">
                    <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setRole(r)}>
                      Editar
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      {inviting && <InviteModal roles={roleList} onClose={() => setInviting(false)} />}
      {editing && <AccessModal key={editing.id} u={editing} roles={roleList} self={editing.id === me?.id} onClose={() => setEditing(null)} />}
      {role && <RoleModal role={role === 'new' ? null : role} onClose={() => setRole(null)} />}
    </>
  )
}
