import type { ServicePlan } from '@/shared/api/types'
import { PLAN_FEATURE, PLAN_FEATURES } from '@/shared/lib/format'
import { cn } from '@/shared/ui/kit'
import { Check, X } from 'lucide-react'

export function PlanFeatureList({ plan, compact }: { plan: Pick<ServicePlan, 'features'>; compact?: boolean }) {
  return (
    <ul className={cn('space-y-1.5', compact && 'space-y-1')}>
      {PLAN_FEATURES.map((f) => {
        const on = f === 'CAMPAIGNS' || plan.features.includes(f)
        return (
          <li key={f} className={cn('flex items-start gap-2 text-[13px]', on ? 'text-graphite' : 'text-muted/70 line-through')}>
            {on ? <Check className="mt-0.5 size-3.5 shrink-0 text-ok" /> : <X className="mt-0.5 size-3.5 shrink-0" />}
            {PLAN_FEATURE[f].label}
          </li>
        )
      })}
    </ul>
  )
}
