import { OPS } from '@/components/admin/area'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CurrentUser, Role } from '@/shared/api/types'
import { hasAnyRole, useMe } from '@/shared/auth/session'
import { areaOfPath } from '@/shared/lib/teamAccess'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useSearchParams } from 'react-router'

export const ALL: Role[] = ['PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE']

export function usePaymentCounts(me: CurrentUser | undefined) {
  const enabled = hasAnyRole(me, ['PLATFORM_FINANCE'])
  const payouts = useQuery({ queryKey: qk.payouts, queryFn: endpoints.payouts, enabled, refetchInterval: 60_000 })
  const receivables = useQuery({ queryKey: [...qk.finance, 'receivables'], queryFn: endpoints.platformReceivables, enabled, refetchInterval: 60_000 })
  const pay = (payouts.data ?? []).filter((p) => p.status === 'INVOICE_UPLOADED' || (p.status === 'APPROVED' && !p.batchId)).length
  const receive = (receivables.data ?? []).filter((r) => r.status === 'OVERDUE').length
  return { pay, receive }
}

export function useCaseCounts(me: CurrentUser | undefined) {
  const enabled = hasAnyRole(me, OPS)
  const w = useQuery({ queryKey: [...qk.admin, 'withdrawals'], queryFn: endpoints.withdrawals, enabled, refetchInterval: 60_000 })
  const inc = useQuery({ queryKey: qk.incidents, queryFn: endpoints.incidents, enabled, refetchInterval: 60_000 })
  return (w.data ?? []).filter((x) => x.status === 'PENDING').length + (inc.data ?? []).filter((x) => x.status === 'OPEN').length
}

/** Estado e ações de AdminArea. */
export function useAdminArea() {
  const { data: me } = useMe()
  const counts = usePaymentCounts(me)
  const cases = useCaseCounts(me)
  return { me, counts, cases }
}

/** Estado e ações de AreaGuard. */
export function useAreaGuard() {
  const { data: me } = useMe()
  const { pathname } = useLocation()
  const area = areaOfPath(pathname)
  return { me, pathname, area }
}

/** Estado e ações de Overview. */
export function useOverview() {
  const { data: me } = useMe()
  return { me }
}

/** Estado e ações de CasesRedirect. */
export function useCasesRedirect() {
  const [params] = useSearchParams()
  const tab = params.get('tab')
  return { tab }
}
