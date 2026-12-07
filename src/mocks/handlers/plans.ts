import type { MyPlan, PlanFeature, ServicePlan, ServicePlanInput } from '@/shared/api/types'
import { audit, getDb, newId, notify, nowIso, persist, platformUsers, usersOfOrg } from '../db'
import { applyPlan, planOf, plansOf } from '../domain/plans'
import { badRequest, conflict, find, forbidden, requireRoles, route } from './http'

/**
 * Planos das empresas de publicidade (reunião de 27/11). A administração cria e edita os planos; a empresa de
 * publicidade escolhe um ao criar a conta e pode mudar depois. A mudança vale para as campanhas que publicar a seguir:
 * nas que já estão a correr, o preço por carro fica o que estava.
 */

const FEATURES: PlanFeature[] = [
  'CAMPAIGNS',
  'KM_TRACKING',
  'MUNICIPAL_LICENSES',
  'BATCH_PAYMENTS',
  'VIA_MEDIA_PAYMENTS',
  'CATEGORIES',
  'INSTALLERS',
  'NO_SHOW',
]
const MANAGERS = ['PLATFORM_ADMIN', 'PLATFORM_FINANCE'] as const

function cleanPlan(body: Partial<ServicePlanInput>): ServicePlanInput {
  const name = String(body.name ?? '').trim()
  const description = String(body.description ?? '').trim()
  const price = Number(body.pricePerVehicle)
  const errors: Record<string, string> = {}
  if (name.length < 2) errors.name = 'Indique o nome do plano.'
  if (!Number.isFinite(price) || price <= 0) errors.pricePerVehicle = 'Indique o valor por carro e por mês.'
  if (Object.keys(errors).length) throw badRequest('Verifique os campos.', errors)
  const features = FEATURES.filter((f) => f === 'CAMPAIGNS' || (body.features ?? []).includes(f))
  return { name, description, pricePerVehicle: Math.round(price * 100) / 100, features }
}

const agencies = () => getDb().orgs.filter((o) => o.type === 'AGENCY')

/** A lista da administração: com quantas empresas de publicidade estão em cada plano. */
function withCounts(plans: ServicePlan[]): ServicePlan[] {
  const all = plansOf(getDb())
  return plans.map((p) => ({ ...p, agencies: agencies().filter((o) => planOf(all, o).id === p.id).length }))
}

function myAgency(user: { orgId: string }) {
  const o = find(getDb().orgs, user.orgId, 'Empresa')
  if (o.type !== 'AGENCY') throw forbidden('Só as empresas de publicidade têm plano.')
  return o
}

export const planHandlers = [
  /** Os planos para escolher no cadastro (sem sessão). */
  route.get('/plans', () => plansOf(getDb()).filter((p) => !p.archived), { auth: false }),

  route.get('/admin/plans', ({ user }) => {
    requireRoles(user, 'PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE')
    return withCounts(plansOf(getDb()))
  }),

  route.post('/admin/plans', ({ user, body }) => {
    requireRoles(user, ...MANAGERS)
    const p: ServicePlan = { id: newId(), ...cleanPlan(body) }
    plansOf(getDb()).push(p)
    audit(user.name, 'plan.create', `plan/${p.id}`, null, p)
    persist()
    return withCounts([p])[0]
  }),

  route.put('/admin/plans/:id', ({ user, params, body }) => {
    requireRoles(user, ...MANAGERS)
    const d = getDb()
    const p = find(plansOf(d), params.id, 'Plano')
    const before = { ...p }
    Object.assign(p, cleanPlan(body))
    // As funções mudam já para quem está no plano; o preço só conta nas campanhas publicadas a seguir.
    for (const o of agencies()) if (planOf(plansOf(d), o).id === p.id) applyPlan(o, p)
    audit(user.name, 'plan.update', `plan/${p.id}`, before, p)
    persist()
    return withCounts([p])[0]
  }),

  /** Arquivar: deixa de aparecer para escolher; quem já o tem continua nele. */
  route.post('/admin/plans/:id/archive', ({ user, params, body }) => {
    requireRoles(user, ...MANAGERS)
    const p = find(plansOf(getDb()), params.id, 'Plano')
    const archived = !!body?.archived
    if (archived && plansOf(getDb()).filter((x) => !x.archived && x.id !== p.id).length === 0) throw conflict('Tem de ficar pelo menos um plano disponível.')
    p.archived = archived
    audit(user.name, archived ? 'plan.archive' : 'plan.restore', `plan/${p.id}`, null, { archived })
    persist()
    return withCounts([p])[0]
  }),

  route.get('/admin/plan-charges', ({ user }) => {
    requireRoles(user, 'PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE')
    return [...(getDb().planCharges ?? [])].sort((a, b) => Number(a.status === 'PAID') - Number(b.status === 'PAID') || a.dueOn.localeCompare(b.dueOn))
  }),

  route.post('/admin/plan-charges/:id/paid', ({ user, params }) => {
    requireRoles(user, ...MANAGERS)
    const ch = find(getDb().planCharges ?? [], params.id, 'Cobrança')
    if (ch.status === 'PAID') throw conflict('Esta cobrança já está paga.')
    ch.status = 'PAID'
    ch.paidAt = nowIso()
    notify(
      usersOfOrg(ch.agencyOrgId, ['AGENCY_ADMIN']),
      'Plano: pagamento recebido',
      `${ch.campaignTitle}: ${ch.amount.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} €.`,
      '/agency/plan',
    )
    audit(user.name, 'plan_charge.paid', `plan_charge/${ch.id}`, { status: 'PENDING' }, { status: 'PAID' })
    persist()
    return ch
  }),

  /** A Via Media muda o plano de uma empresa de publicidade. */
  route.put('/admin/organizations/:id/plan', ({ user, params, body }) => {
    requireRoles(user, ...MANAGERS)
    const d = getDb()
    const o = find(d.orgs, params.id, 'Empresa')
    if (o.type !== 'AGENCY') throw badRequest('Só as empresas de publicidade têm plano.')
    const p = find(plansOf(d), String(body?.planId ?? ''), 'Plano')
    const before = planOf(plansOf(d), o).name
    applyPlan(o, p)
    notify(
      usersOfOrg(o.id),
      'Plano alterado',
      `A Via Media passou a sua conta para o plano ${p.name}: ${p.pricePerVehicle.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} € por carro e por mês.`,
      '/agency/plan',
    )
    audit(user.name, 'organization.plan', `organization/${o.id}`, { plan: before }, { plan: p.name })
    persist()
    return o
  }),

  route.get('/me/plan', ({ user }): MyPlan => {
    const d = getDb()
    const o = myAgency(user)
    return {
      plan: planOf(plansOf(d), o),
      plans: plansOf(d).filter((p) => !p.archived),
      charges: (d.planCharges ?? []).filter((c) => c.agencyOrgId === o.id).sort((a, b) => b.dueOn.localeCompare(a.dueOn)),
    }
  }),

  /** A empresa de publicidade muda de plano: vale para as campanhas que publicar a partir de agora. */
  route.put('/me/plan', ({ user, body }) => {
    requireRoles(user, 'AGENCY_ADMIN')
    const d = getDb()
    const o = myAgency(user)
    const p = find(plansOf(d), String(body?.planId ?? ''), 'Plano')
    if (p.archived) throw badRequest('Este plano já não está disponível.')
    const before = planOf(plansOf(d), o)
    if (before.id === p.id) throw conflict('Já está neste plano.')
    applyPlan(o, p)
    notify(
      [...platformUsers('PLATFORM_ADMIN'), ...platformUsers('PLATFORM_FINANCE')],
      'Mudança de plano',
      `${o.name} passou do plano ${before.name} para o ${p.name}.`,
      '/admin/plans',
    )
    audit(user.name, 'organization.plan', `organization/${o.id}`, { plan: before.name }, { plan: p.name })
    persist()
    return { plan: p, plans: plansOf(d).filter((x) => !x.archived), charges: (d.planCharges ?? []).filter((c) => c.agencyOrgId === o.id) } satisfies MyPlan
  }),
]
