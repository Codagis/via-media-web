import { useSearch, useTabParam } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AccountReview, ChangeRequest, Organization, OrgType } from '@/shared/api/types'
import { ORG_TYPE } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const ACCOUNTS = [...qk.admin, 'accounts']

/** Estado e ações de Accounts. */
export function useAccounts() {
  const [tab, setTab] = useTabParam(['new', 'iban', 'change'] as const)
  const accounts = useQuery({ queryKey: ACCOUNTS, queryFn: endpoints.accountReviews })
  const ibans = useQuery({ queryKey: [...ACCOUNTS, 'iban'], queryFn: endpoints.ibanRequests })
  const changes = useQuery({ queryKey: [...ACCOUNTS, 'changes'], queryFn: endpoints.changeRequests })
  const search = useSearch()
  const [type, setType] = useState<OrgType | ''>('')
  const [openA, setOpenA] = useState<AccountReview | null>(null)
  const [openI, setOpenI] = useState<Organization | null>(null)
  const [openC, setOpenC] = useState<ChangeRequest | null>(null)
  const byType = (t: OrgType) => !type || t === type
  const newOnes = (accounts.data ?? []).filter((a) => byType(a.org.type) && search.match(a.org.name, a.org.nif, a.org.email, a.responsible?.name))
  const ibanOnes = (ibans.data ?? []).filter((o) => byType(o.type) && search.match(o.name, o.nif, o.email))
  const changeOnes = (changes.data ?? [])
    .filter((r) => search.match(r.userName, r.orgName))
    .sort((a, b) => Number(b.status === 'PENDING') - Number(a.status === 'PENDING') || b.createdAt.localeCompare(a.createdAt))
  const types = [...new Set([...(accounts.data ?? []).map((a) => a.org.type), ...(ibans.data ?? []).map((o) => o.type)])]
  const clear = () => {
    search.setQ('')
    setType('')
  }
  const cur = {
    new: { q: accounts, list: newOnes, empty: 'Sem contas por validar' },
    iban: { q: ibans, list: ibanOnes, empty: 'Sem IBAN novos por analisar' },
    change: { q: changes, list: changeOnes, empty: 'Sem pedidos de motoristas' },
  }[tab]
  const kindOf = (o: Organization) => (o.directBrand ? 'Marca com campanhas próprias' : ORG_TYPE[o.type])
  return {
    tab,
    setTab,
    accounts,
    ibans,
    changes,
    search,
    type,
    setType,
    openA,
    setOpenA,
    openI,
    setOpenI,
    openC,
    setOpenC,
    newOnes,
    ibanOnes,
    changeOnes,
    types,
    clear,
    cur,
    kindOf,
  }
}

/** Estado e ações de AccountModal. */
export function useAccountModal({ a, onClose }: Pick<{ a: AccountReview; onClose: () => void }, 'a' | 'onClose'>) {
  const [note, setNote] = useState('')
  const decide = useAction((approve: boolean) => endpoints.decideAccount(a.org.id, approve, note), {
    success: (o) => (o.approval === 'APPROVED' ? 'Conta aprovada' : 'Conta recusada'),
    invalidate: [qk.admin],
    onSuccess: onClose,
  })
  const o = a.org
  return { note, setNote, decide, o }
}

/** Estado e ações de IbanModal. */
export function useIbanModal({ o, onClose }: Pick<{ o: Organization; onClose: () => void }, 'o' | 'onClose'>) {
  const [note, setNote] = useState('')
  const decide = useAction((approve: boolean) => endpoints.decideIban(o.id, approve, note), {
    success: (r) => (r.ibanRequest ? 'IBAN recusado' : 'IBAN aprovado'),
    invalidate: [qk.admin],
    onSuccess: onClose,
  })
  return { note, setNote, decide }
}

/** Estado e ações de ChangeModal. */
export function useChangeModal({ r, onClose }: Pick<{ r: ChangeRequest; onClose: () => void }, 'r' | 'onClose'>) {
  const [note, setNote] = useState('')
  const resolve = useAction(() => endpoints.resolveChangeRequest(r.id, note), {
    success: 'Pedido tratado: o motorista foi avisado',
    invalidate: [qk.admin],
    onSuccess: onClose,
  })
  const pending = r.status === 'PENDING'
  return { note, setNote, resolve, pending }
}
