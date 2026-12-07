import { useParamState, useSearch, useTabParam } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { PlanCharge, PlanFeature, ServicePlan, ServicePlanInput } from '@/shared/api/types'
import { PLAN_FEATURES } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const EMPTY: ServicePlanInput = { name: '', description: '', pricePerVehicle: 5, features: ['CAMPAIGNS'] }

/** Estado e ações de PlanModal. */
export function usePlanModal({ plan, onClose }: Pick<{ plan: ServicePlan | null; onClose: () => void }, 'plan' | 'onClose'>) {
  const [f, setF] = useState<ServicePlanInput>(
    plan ? { name: plan.name, description: plan.description, pricePerVehicle: plan.pricePerVehicle, features: plan.features } : EMPTY,
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(() => (plan ? endpoints.updatePlan(plan.id, f) : endpoints.createPlan(f)), {
    success: plan ? 'Plano atualizado' : 'Plano criado',
    invalidate: [qk.admin],
    onSuccess: onClose,
  })
  const toggle = (k: PlanFeature, on: boolean) =>
    setF((x) => ({ ...x, features: PLAN_FEATURES.filter((p) => p === 'CAMPAIGNS' || (p === k ? on : x.features.includes(p))) }))
  return { f, setF, errors, setErrors, save, toggle }
}

/** Estado e ações de PlanCards. */
export function usePlanCards() {
  const { data = [], isLoading } = useQuery({ queryKey: [...qk.admin, 'plans'], queryFn: endpoints.adminPlans })
  const [editing, setEditing] = useState<ServicePlan | 'new' | null>(null)
  const archive = useAction((p: ServicePlan) => endpoints.archivePlan(p.id, !p.archived), {
    success: (p) => (p.archived ? 'Plano arquivado' : 'Plano disponível outra vez'),
    invalidate: [qk.admin],
  })
  return { data, isLoading, editing, setEditing, archive }
}

/** Estado e ações de Charges. */
export function useCharges() {
  const { data = [], isLoading } = useQuery({ queryKey: [...qk.admin, 'plan-charges'], queryFn: endpoints.planCharges })
  const search = useSearch()
  const [agency, setAgency] = useParamState('agencia')
  const [status, setStatus] = useParamState<PlanCharge['status']>('estado')
  const pay = useAction((id: string) => endpoints.markPlanChargePaid(id), { success: 'Cobrança marcada como paga', invalidate: [qk.admin] })
  const found = data.filter((c) => search.match(c.agencyName, c.campaignTitle, c.planName))
  const list = found.filter((c) => (!agency || c.agencyName === agency) && (!status || c.status === status))
  const agencies = [...new Set(data.map((c) => c.agencyName))].sort((a, b) => a.localeCompare(b, 'pt'))
  const filtered = search.active || !!agency || !!status
  const clear = () => {
    search.setQ('')
    setAgency('')
    setStatus('')
  }
  const open = list.filter((c) => c.status === 'PENDING').reduce((s, c) => s + c.amount, 0)
  return { data, isLoading, search, agency, setAgency, status, setStatus, pay, found, list, agencies, filtered, clear, open }
}

/** Estado e ações de PlansPage. */
export function usePlansPage() {
  const [tab, setTab] = useTabParam(['plans', 'charges'] as const)
  return { tab, setTab }
}
