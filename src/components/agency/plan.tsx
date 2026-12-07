import { endpoints } from '@/shared/api/endpoints'
import type { PlanFeature } from '@/shared/api/types'
import { hasAnyRole, useMe } from '@/shared/auth/session'
import { PLAN_FEATURE } from '@/shared/lib/format'
import { Notice } from '@/shared/ui/kit'
import { useQuery } from '@tanstack/react-query'
import { Lock } from 'lucide-react'
import { Link } from 'react-router'

export const MY_PLAN = ['my-plan'] as const

export function usePlan() {
  const { data: me } = useMe()
  const q = useQuery({ queryKey: MY_PLAN, queryFn: endpoints.myPlan, enabled: !!me && hasAnyRole(me, ['AGENCY_ADMIN', 'AGENCY_USER']) })
  const plan = q.data?.plan
  return { plan, has: (f: PlanFeature) => !plan || f === 'CAMPAIGNS' || plan.features.includes(f) }
}

export function LockedFeature({ feature, className, brand }: { feature: PlanFeature; className?: string; brand?: boolean }) {
  return (
    <Notice
      tone="neutral"
      icon={<Lock className="size-4" />}
      title={`${PLAN_FEATURE[feature].label}: ${brand ? 'não incluído no plano da empresa de publicidade' : 'não incluído no seu plano'}`}
      className={className}
    >
      {PLAN_FEATURE[feature].hint}{' '}
      {!brand && (
        <Link to="/agency/plan" className="font-semibold text-electric">
          Ver os planos
        </Link>
      )}
    </Notice>
  )
}
