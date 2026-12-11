import { AdminUser, KIND, kindOf, useAccounts } from '@/components/admin/users'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AccountAlertKind, Organization, Role, User } from '@/shared/api/types'
import { hasAnyRole, useMe } from '@/shared/auth/session'
import { date, type Tone } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useParams } from 'react-router'

export const TEAM_ROLES: Role[] = ['PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE']

export const PERSON: Record<User['status'], [string, Tone]> = {
  ACTIVE: ['Ativo', 'green'],
  SUSPENDED: ['Suspenso', 'amber'],
  BLOCKED: ['Bloqueado', 'red'],
  CLOSED: ['Encerrado', 'neutral'],
}

/** Estado e ações de AccountPage. */
export function useAccountPage() {
  const { orgId } = useParams()
  const { data: me } = useMe()
  const isAdmin = hasAnyRole(me, ['PLATFORM_ADMIN'])
  const canPay = hasAnyRole(me, ['PLATFORM_ADMIN', 'PLATFORM_FINANCE'])
  const { users, orgs, loading } = useAccounts()
  const [alerting, setAlerting] = useState<{ userId: string; kind: AccountAlertKind } | null>(null)
  const [editing, setEditing] = useState<AdminUser | null>(null)
  const [target, setTarget] = useState<{ user: AdminUser; status: User['status'] } | null>(null)
  return { orgId, me, isAdmin, canPay, users, orgs, loading, alerting, setAlerting, editing, setEditing, target, setTarget }
}

/** Estado e ações de StateCard. */
export function useStateCard({ o }: Pick<{ o: Organization; isAdmin: boolean }, 'o'>) {
  const [note, setNote] = useState('')
  const decide = useAction((approve: boolean) => endpoints.decideAccount(o.id, approve, note), {
    success: (r) => (r.approval === 'APPROVED' ? 'Conta aprovada' : 'Conta recusada'),
    invalidate: [qk.admin],
  })
  return { note, setNote, decide }
}

/** Estado e ações de PaymentsCard. */
export function usePaymentsCard({ o }: Pick<{ o: Organization; isAdmin: boolean; canPay: boolean }, 'o'>) {
  const [note, setNote] = useState('')
  const inv = [qk.admin, qk.finance, qk.payouts]
  const decide = useAction((approve: boolean) => endpoints.decideIban(o.id, approve, note), {
    success: (r) => (r.ibanRequest ? 'IBAN recusado' : 'IBAN aprovado'),
    invalidate: inv,
  })
  const plans = useQuery({ queryKey: [...qk.admin, 'plans'], queryFn: endpoints.adminPlans, enabled: o.type === 'AGENCY' })
  const setPlan = useAction((planId: string) => endpoints.setAgencyPlan(o.id, planId), { success: 'Plano alterado', invalidate: [...inv, qk.admin] })
  const req = o.ibanRequest
  const agency = o.type === 'AGENCY'
  const plan = plans.data?.find((p) => p.id === o.planId) ?? plans.data?.find((p) => p.id === 'plan-profissional')
  return { note, setNote, decide, plans, setPlan, req, agency, plan }
}

/** Estado e ações de DataCard. */
export function useDataCard({ o }: Pick<{ o: Organization; isAdmin: boolean }, 'o'>) {
  const [f, setF] = useState({ name: o.name, email: o.email, address: o.address, postalCode: o.postalCode ?? '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(() => endpoints.updateOrganization(o.id, f), { success: 'Dados da conta guardados', invalidate: [qk.admin, qk.finance] })
  const put = (k: keyof typeof f) => (v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setErrors(({ [k]: _, ...rest }) => rest)
  }
  const dirty = f.name !== o.name || f.email !== o.email || f.address !== o.address || f.postalCode !== (o.postalCode ?? '')
  const fixed: [string, string][] = [
    ['Tipo', KIND[kindOf(o)]],
    ['NIF', o.nif || '—'],
    ['Responsável', o.managerName ? `${o.managerName} · ${o.managerEmail}${o.managerPhone ? ` · ${o.managerPhone}` : ''}` : '—'],
    ['Criada em', date(o.createdAt)],
  ]
  return { f, errors, setErrors, save, put, dirty, fixed }
}

/** Estado e ações de StatusModal. */
export function useStatusModal({
  target,
  onClose,
}: Pick<{ target: { user: AdminUser; status: User['status'] } | null; onClose: () => void }, 'target' | 'onClose'>) {
  const [reason, setReason] = useState('')
  const close = () => {
    setReason('')
    onClose()
  }
  const act = useAction(() => endpoints.setUserStatus(target!.user.id, target!.status, reason), {
    success: (u) => (u.status === 'ACTIVE' ? 'Conta reativada' : 'Conta bloqueada'),
    invalidate: [qk.admin, qk.alerts],
    onSuccess: close,
  })
  return { reason, setReason, close, act }
}

/** Estado e ações de EditUserModal. */
export function useEditUserModal({
  user: u,
  self,
  onClose,
}: Pick<
  {
    user: AdminUser
    self: boolean
    onClose: () => void
    onStatus: (status: User['status']) => void
    /** Contas de clientes e parceiros: alerta de suspensão ou bloqueio, com a mensagem e o registo. */ onAlert?: (kind: AccountAlertKind) => void
  },
  'user' | 'self' | 'onClose'
>) {
  const team = u.roles.some((r) => TEAM_ROLES.includes(r))
  const [f, setF] = useState({ name: u.name, email: u.email, phone: u.phone, roles: u.roles.filter((r) => TEAM_ROLES.includes(r)) })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(() => endpoints.updateUser(u.id, { name: f.name, email: f.email, phone: f.phone, roles: team ? f.roles : undefined }), {
    success: 'Utilizador atualizado',
    // Quem muda os próprios acessos vê logo o menu certo.
    invalidate: self ? [qk.admin, qk.me] : [qk.admin],
    onSuccess: onClose,
  })
  const put = (k: 'name' | 'email' | 'phone') => (v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setErrors(({ [k]: _, ...rest }) => rest)
  }
  const toggle = (r: Role, on: boolean) => {
    setF((x) => ({ ...x, roles: on ? [...x.roles, r] : x.roles.filter((y) => y !== r) }))
    setErrors(({ roles: _, ...rest }) => rest)
  }
  return { team, f, errors, setErrors, save, put, toggle }
}
