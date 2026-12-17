import { FIN, OPS } from '@/components/admin/area'
import { useSearch } from '@/components/common/listTools'
import { useProblemList } from '@/components/common/problemList'
import { endpoints, qk } from '@/shared/api/endpoints'
import { hasAnyRole, useMe } from '@/shared/auth/session'
import { INCIDENT_TYPE } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router'

export type WithdrawalRow = Awaited<ReturnType<typeof endpoints.withdrawals>>[number]

export type IncidentRow = Awaited<ReturnType<typeof endpoints.incidents>>[number]

export const WITHDRAWAL_STATE: Record<WithdrawalRow['status'], [string, 'amber' | 'green' | 'red']> = {
  PENDING: ['Por analisar', 'amber'],
  ACCEPTED: ['Aceite', 'green'],
  WARNED: ['Alerta enviado', 'amber'],
  SUSPENDED: ['Suspenso', 'red'],
  BLOCKED: ['Bloqueado', 'red'],
}

/** Estado e ações de Cases. */
export function useCases() {
  const { data: me } = useMe()
  const fin = hasAnyRole(me, FIN)
  const ops = hasAnyRole(me, OPS)
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab')
  const tab = (asked === 'p' && fin ? 'p' : asked === 'w' && ops ? 'w' : asked === 'i' && ops ? 'i' : asked === 'a' && ops ? 'a' : fin ? 'p' : 'w') as
    'p' | 'w' | 'i' | 'a'
  const setTab = (t: 'p' | 'w' | 'i' | 'a') => setParams({ tab: t }, { replace: true })
  const alerts = useQuery({ queryKey: qk.alerts, queryFn: endpoints.accountAlerts, enabled: ops })
  const openIssues = useQuery({ queryKey: qk.openIssues, queryFn: endpoints.openPaymentIssuesCount, enabled: fin })
  // Só a aba Pagamentos pede a lista (a API devolve à Via Media os escalados e aqueles em que ela é parte).
  const problems = useProblemList({ enabled: fin && tab === 'p' })
  const w = useQuery({ queryKey: [...qk.admin, 'withdrawals'], queryFn: endpoints.withdrawals, enabled: ops })
  const inc = useQuery({ queryKey: qk.incidents, queryFn: endpoints.incidents, enabled: ops })
  const [openW, setOpenW] = useState<WithdrawalRow | null>(null)
  const [openI, setOpenI] = useState<IncidentRow | null>(null)
  const search = useSearch()
  const [state, setState] = useState<'OPEN' | 'DONE' | ''>('')
  const wList = (w.data ?? [])
    .filter((x) => search.match(x.plate, x.campaignTitle, x.orgName, x.userName, x.reason) && (!state || (state === 'OPEN') === (x.status === 'PENDING')))
    .sort((a, b) => Number(b.status === 'PENDING') - Number(a.status === 'PENDING') || b.createdAt.localeCompare(a.createdAt))
  const iList = (inc.data ?? [])
    .filter(
      (x) =>
        search.match(x.plate, x.campaignTitle, x.reporterName, x.description, INCIDENT_TYPE[x.type]) &&
        (!state || (state === 'OPEN') === (x.status === 'OPEN')),
    )
    .sort((a, b) => Number(b.status === 'OPEN') - Number(a.status === 'OPEN') || b.createdAt.localeCompare(a.createdAt))
  const clear = () => {
    search.setQ('')
    setState('')
  }
  const loading = tab === 'w' ? w.isLoading : inc.isLoading
  const total = tab === 'w' ? (w.data?.length ?? 0) : (inc.data?.length ?? 0)
  const shown = tab === 'w' ? wList.length : iList.length
  return {
    fin,
    ops,
    tab,
    setTab,
    alerts,
    openIssues,
    problems,
    w,
    inc,
    openW,
    setOpenW,
    openI,
    setOpenI,
    search,
    state,
    setState,
    wList,
    iList,
    clear,
    loading,
    total,
    shown,
  }
}

/** Estado e ações de WithdrawalModal. */
export function useWithdrawalModal({ x, onClose }: Pick<{ x: WithdrawalRow; onClose: () => void }, 'x' | 'onClose'>) {
  const [note, setNote] = useState('')
  const decide = useAction((d: 'ACCEPTED' | 'WARNED' | 'BLOCKED') => endpoints.decideWithdrawal(x.id, d, note), {
    success: 'Decisão registada e utilizador notificado',
    invalidate: [qk.admin],
    onSuccess: onClose,
  })
  const pending = x.status === 'PENDING'
  return { note, setNote, decide, pending }
}

/** Estado e ações de IncidentModal. */
export function useIncidentModal({ x, onClose }: Pick<{ x: IncidentRow; onClose: () => void }, 'x' | 'onClose'>) {
  const [note, setNote] = useState('')
  const resolve = useAction((resume: boolean) => endpoints.resolveIncident(x.id, note || 'Resolvido', resume), {
    success: 'Incidente resolvido',
    invalidate: [qk.incidents, qk.admin],
    onSuccess: onClose,
  })
  const open = x.status === 'OPEN'
  return { note, setNote, resolve, open }
}
