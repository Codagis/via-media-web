import { AdminUser, KIND, Kind, useAccounts } from '@/components/admin/users'
import { usePage, useSearch, useTabParam } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AccountInvite, AccountInviteKind, Organization } from '@/shared/api/types'
import { hasAnyRole, useMe } from '@/shared/auth/session'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'

export const KINDS = Object.keys(KIND) as Kind[]

export const INVITE_KIND: Record<AccountInviteKind, Kind> = {
  TEAM: 'TEAM',
  AGENCY: 'AGENCY',
  DIRECT_BRAND: 'DIRECT_BRAND',
  FLEET: 'FLEET',
  INSTALLER: 'INSTALLER',
}

export const TABS = ['ALL', 'APPROVED', 'PENDING', 'INVITED', 'RESTRICTED'] as const

export type Tab = (typeof TABS)[number]

export const TAB_LABEL: Record<Tab, string> = {
  ALL: 'Todas',
  APPROVED: 'Validadas',
  PENDING: 'Por validar',
  INVITED: 'Por ativar',
  RESTRICTED: 'Com alerta ou bloqueio',
}

export interface Row {
  key: string
  name: string
  kind: Kind
  people: AdminUser[]
  org?: Organization
  invite?: AccountInvite
}

export const INVITES = [...qk.admin, 'account-invites']

export const restricted = (people: AdminUser[]) => people.some((u) => u.status !== 'ACTIVE' || !!u.warning)

/** Estado e ações de UsersPage. */
export function useUsersPage() {
  const { data: me } = useMe()
  const isAdmin = hasAnyRole(me, ['PLATFORM_ADMIN'])
  const navigate = useNavigate()
  const { users, orgs, loading } = useAccounts()
  const invites = useQuery({ queryKey: INVITES, queryFn: endpoints.accountInvites, enabled: isAdmin })
  const [kind, setKind] = useState<Kind | ''>('')
  const [tab, setTab] = useTabParam(TABS)
  const search = useSearch()
  const [creating, setCreating] = useState(false)
  // Muda de filtro ou de pesquisa → volta à primeira página.
  const [page, setPage] = usePage(`${tab}|${kind}|${search.q}`)
  const cancel = useAction((id: string) => endpoints.cancelAccountInvite(id), {
    success: 'Convite cancelado: o link deixou de funcionar',
    invalidate: [INVITES],
  })
  return { isAdmin, navigate, users, orgs, loading, invites, kind, setKind, tab, setTab, search, creating, setCreating, cancel, page, setPage }
}
