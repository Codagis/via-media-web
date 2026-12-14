import { useSearch, useTabParam } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AccessLevel, Perms, TeamRoleDef, User } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { AREAS, noPerms, samePerms } from '@/shared/lib/teamAccess'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const USERS = [...qk.admin, 'users']

export const INVITES = [...qk.admin, 'account-invites']

export const ROLES = [...qk.admin, 'team-roles']

export const TEAM = ['PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE']

export type TeamUser = User & { orgName: string; effectivePerms?: Perms }

export type RoleRow = TeamRoleDef & { people: number }

export const PERSON: Record<User['status'], [string, 'green' | 'amber' | 'red']> = {
  ACTIVE: ['Ativo', 'green'],
  SUSPENDED: ['Suspenso', 'amber'],
  BLOCKED: ['Bloqueado', 'red'],
  CLOSED: ['Encerrado', 'red'],
}

export const summary = (p: Perms) => {
  const manage = AREAS.filter((a) => p[a.key] === 'manage').map((a) => a.label)
  const view = AREAS.filter((a) => p[a.key] === 'view').map((a) => a.label)
  return [manage.length ? `Gere: ${manage.join(', ')}` : '', view.length ? `Consulta: ${view.join(', ')}` : ''].filter(Boolean).join(' · ')
}

/** Estado e ações de PermissionGrid. */
export function usePermissionGrid({
  value,
  onChange,
}: Pick<
  {
    value: Perms
    onChange?: (p: Perms) => void
    readOnly?: boolean
    /** Assinala o que difere do cargo. */ compareTo?: Perms
  },
  'value' | 'onChange'
>) {
  const set = (key: keyof Perms, level: AccessLevel) => onChange?.({ ...value, [key]: level })
  const allView = AREAS.every((a) => value[a.key] !== 'none')
  return { set, allView }
}

/** Estado e ações de RoleAndPerms. */
export function useRoleAndPerms({
  roles,
  roleId,
  perms,
}: Pick<
  {
    roles: RoleRow[]
    roleId: string
    perms: Perms | null
    onRole: (id: string) => void
    onPerms: (p: Perms | null) => void
    error?: string
  },
  'roles' | 'roleId' | 'perms'
>) {
  const role = roles.find((r) => r.id === roleId)
  const [open, setOpen] = useState(!!perms)
  const current = perms ?? role?.perms ?? noPerms()
  const custom = !!perms && !!role && !samePerms(perms, role.perms)
  return { role, open, setOpen, current, custom }
}

/** Estado e ações de InviteModal. */
export function useInviteModal({ roles, onClose }: Pick<{ roles: RoleRow[]; onClose: () => void }, 'roles' | 'onClose'>) {
  const [f, setF] = useState({ name: '', email: '', phone: '' })
  const [roleId, setRoleId] = useState(roles.find((r) => r.id === 'ops')?.id ?? roles[0]?.id ?? '')
  const [perms, setPerms] = useState<Perms | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const create = useAction(
    () =>
      endpoints.createAccountInvite({
        kind: 'TEAM',
        roles: [],
        companyName: '',
        nif: '',
        name: f.name,
        email: f.email,
        phone: f.phone,
        teamRoleId: roleId,
        perms,
      }),
    {
      success: (i) => `Link de ativação enviado para ${i.email}`,
      invalidate: [INVITES],
      onSuccess: onClose,
    },
  )
  const put = (k: keyof typeof f) => (v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setErrors(({ [k]: _, ...rest }) => rest)
  }
  return { f, roleId, setRoleId, perms, setPerms, errors, setErrors, create, put }
}

/** Estado e ações de AccessModal. */
export function useAccessModal({
  u,
  roles,
  self,
  onClose,
}: Pick<{ u: TeamUser; roles: RoleRow[]; self: boolean; onClose: () => void }, 'u' | 'roles' | 'self' | 'onClose'>) {
  const [roleId, setRoleId] = useState(u.teamRoleId ?? roles.find((r) => u.effectivePerms && samePerms(r.perms, u.effectivePerms))?.id ?? roles[0]?.id ?? '')
  const role = roles.find((r) => r.id === roleId)
  const [perms, setPerms] = useState<Perms | null>(u.perms ?? (u.effectivePerms && role && !samePerms(u.effectivePerms, role.perms) ? u.effectivePerms : null))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(() => endpoints.setTeamAccess(u.id, roleId, perms), {
    success: 'Cargo e permissões atualizados',
    invalidate: self ? [USERS, ROLES, qk.me] : [USERS, ROLES],
    onSuccess: onClose,
  })
  const status = useAction((s: User['status']) => endpoints.setUserStatus(u.id, s, s === 'BLOCKED' ? 'Acesso retirado pela administração' : ''), {
    success: (x) => (x.status === 'ACTIVE' ? 'Acesso reativado' : 'Acesso bloqueado'),
    invalidate: [USERS],
    onSuccess: onClose,
  })
  return { roleId, setRoleId, perms, setPerms, errors, setErrors, save, status }
}

/** Estado e ações de RoleModal. */
export function useRoleModal({ role, onClose }: Pick<{ role: RoleRow | null; onClose: () => void }, 'role' | 'onClose'>) {
  const [name, setName] = useState(role?.name ?? '')
  const [description, setDescription] = useState(role?.description ?? '')
  const [perms, setPerms] = useState<Perms>(role?.perms ?? { ...noPerms(), dashboard: 'view' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(
    () => (role ? endpoints.updateTeamRole(role.id, { name, description, perms }) : endpoints.createTeamRole({ name, description, perms })),
    {
      success: role ? 'Cargo atualizado: vale já para quem o tem' : 'Cargo criado',
      invalidate: [ROLES, USERS, qk.me],
      onSuccess: onClose,
    },
  )
  const remove = useAction(() => endpoints.deleteTeamRole(role!.id), { success: 'Cargo apagado', invalidate: [ROLES], onSuccess: onClose })
  return { name, setName, description, setDescription, perms, setPerms, errors, setErrors, save, remove }
}

/** Estado e ações de TeamPage. */
export function useTeamPage() {
  const { data: me } = useMe()
  const [tab, setTab] = useTabParam(['people', 'roles'] as const)
  const users = useQuery({ queryKey: USERS, queryFn: endpoints.users })
  const roles = useQuery({ queryKey: ROLES, queryFn: endpoints.teamRoles })
  const invites = useQuery({ queryKey: INVITES, queryFn: endpoints.accountInvites })
  const cancel = useAction((id: string) => endpoints.cancelAccountInvite(id), {
    success: 'Convite cancelado: o link deixou de funcionar',
    invalidate: [INVITES],
  })
  const [inviting, setInviting] = useState(false)
  const [editing, setEditing] = useState<TeamUser | null>(null)
  const [role, setRole] = useState<RoleRow | 'new' | null>(null)
  const search = useSearch()
  return { me, tab, setTab, users, roles, invites, cancel, inviting, setInviting, editing, setEditing, role, setRole, search }
}
