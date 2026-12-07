import type { Campaign, Organization, PlanCharge, PlanFeature, ServicePlan } from '@/shared/api/types'
import { campaignMonths } from './pricing'
import { installmentDates } from './payout'

/**
 * Planos das empresas de publicidade (reunião de 27/11): a Via Media cobra por carro ativo e por mês, a partir do
 * momento em que a campanha ativa, nas mesmas datas em que se pagam os participantes. Cada plano liga funções.
 */
export const DEFAULT_PLANS: ServicePlan[] = [
  {
    id: 'plan-basico',
    name: 'Básico',
    description: 'Para lançar campanhas e acompanhar as instalações.',
    pricePerVehicle: 3,
    features: ['CAMPAIGNS'],
  },
  {
    id: 'plan-profissional',
    name: 'Profissional',
    description: 'Com quilometragem, categorias, confirmações de no-show e pagamentos em lote.',
    pricePerVehicle: 5,
    features: ['CAMPAIGNS', 'KM_TRACKING', 'CATEGORIES', 'NO_SHOW', 'BATCH_PAYMENTS'],
  },
  {
    id: 'plan-completo',
    name: 'Completo',
    description: 'Tudo, com os pagamentos aos participantes feitos pela Via Media.',
    pricePerVehicle: 8,
    features: ['CAMPAIGNS', 'KM_TRACKING', 'MUNICIPAL_LICENSES', 'BATCH_PAYMENTS', 'VIA_MEDIA_PAYMENTS', 'CATEGORIES', 'INSTALLERS', 'NO_SHOW'],
  },
]

export const DEFAULT_PLAN_ID = 'plan-profissional'

/** O plano da empresa de publicidade; sem plano, ou com um plano que já não existe, vale o de base. */
export function planOf(plans: ServicePlan[], o: Pick<Organization, 'planId'> | undefined): ServicePlan {
  return plans.find((p) => p.id === o?.planId) ?? plans.find((p) => p.id === DEFAULT_PLAN_ID) ?? plans[0]
}

/** Lançar campanhas está sempre incluído. */
export const planHas = (p: ServicePlan, f: PlanFeature) => f === 'CAMPAIGNS' || p.features.includes(f)

/** Os pagamentos pela Via Media e o ficheiro XML vêm do plano. */
export function applyPlan(o: Organization, p: ServicePlan) {
  o.planId = p.id
  o.servicePackage = planHas(p, 'VIA_MEDIA_PAYMENTS') ? 'WITH_PAYMENTS' : 'PLATFORM_ONLY'
  o.paymentFile = planHas(p, 'BATCH_PAYMENTS')
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * As cobranças do plano de uma campanha que ativou: uma por cada data de pagamento aos participantes.
 * No plano mensal cobra um mês por data; no pagamento único, a campanha inteira de uma vez.
 */
export function planChargesFor(
  c: Pick<
    Campaign,
    'id' | 'title' | 'advertiserName' | 'paymentPlan' | 'startsOn' | 'endsOn' | 'agencyOrgId' | 'agencyName' | 'planName' | 'planFeePerVehicle'
  >,
  vehicles: number,
  plan: ServicePlan,
  newId: () => string,
): PlanCharge[] {
  const price = c.planFeePerVehicle ?? plan.pricePerVehicle
  const dates = installmentDates(c)
  const months = c.paymentPlan.kind === 'SINGLE' ? campaignMonths(c.startsOn, c.endsOn) : 1
  const title = `${c.advertiserName.split(',')[0]} — ${c.title}`
  return dates.map((dueOn, i) => ({
    id: newId(),
    agencyOrgId: c.agencyOrgId,
    agencyName: c.agencyName,
    campaignId: c.id,
    campaignTitle: dates.length > 1 ? `${title} (${i + 1}/${dates.length})` : title,
    planName: c.planName ?? plan.name,
    vehicles,
    months,
    pricePerVehicle: price,
    amount: round2(price * vehicles * months),
    dueOn,
    status: 'PENDING',
    paidAt: null,
  }))
}

/** Os planos guardados; numa base antiga, os de base. */
export const plansOf = (d: { servicePlans?: ServicePlan[] }) => (d.servicePlans ??= structuredClone(DEFAULT_PLANS))

/** O plano da empresa de publicidade dona da campanha. */
export function agencyPlan(d: { servicePlans?: ServicePlan[]; orgs: Organization[] }, agencyOrgId: string) {
  return planOf(
    plansOf(d),
    d.orgs.find((o) => o.id === agencyOrgId),
  )
}
