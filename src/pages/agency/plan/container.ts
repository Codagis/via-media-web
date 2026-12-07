import { MY_PLAN } from '@/components/agency/plan'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { ServicePlan } from '@/shared/api/types'
import { hasAnyRole, useMe } from '@/shared/auth/session'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

/** Estado e ações de PlanPage. */
export function usePlanPage() {
  const { data: me } = useMe()
  const { data, isLoading } = useQuery({ queryKey: MY_PLAN, queryFn: endpoints.myPlan })
  const [changing, setChanging] = useState<ServicePlan | null>(null)
  const change = useAction((p: ServicePlan) => endpoints.changeMyPlan(p.id), {
    success: (r) => `Passou para o plano ${r.plan.name}`,
    invalidate: [MY_PLAN, qk.me],
    onSuccess: () => setChanging(null),
  })
  const isAdmin = hasAnyRole(me, ['AGENCY_ADMIN'])
  return { data, isLoading, changing, setChanging, change, isAdmin }
}
