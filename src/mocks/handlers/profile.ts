import { HttpResponse } from 'msw'
import type { MfaStatus, NotificationPreference, NotificationTopic, User } from '@/shared/api/types'
import { canCloseAccount, contactProblems, isPlatformTeam } from '@/shared/lib/profile'
import { joinPhone, phoneParts } from '@/shared/lib/fields'
import { audit, getDb, nowIso, org, setSession } from '../db'
import { closureRefusals } from '../domain/profile'
import { toCurrentUser } from './identity'
import { badRequest, Problem, Raw, route } from './http'

/** O meu perfil (T-01.01) na demonstração: o mesmo contrato da API real (`/api/v1/me/...`). */

const TOPICS: Omit<NotificationPreference, 'enabled'>[] = [
  { code: 'NEW_CAMPAIGNS', label: 'Novas campanhas', description: 'Campanhas abertas para o seu carro ou a sua conta.', optional: true },
  { code: 'MARKETING', label: 'Marketing', description: 'Novidades e promoções da Via Media.', optional: true },
  { code: 'CONFIRMATIONS', label: 'Confirmações', description: 'Pedidos de confirmação e lembretes das campanhas em que participa.', optional: false },
  { code: 'PAYMENTS', label: 'Pagamentos', description: 'Prestações, pagamentos recebidos e pedidos de fatura.', optional: false },
  { code: 'ALERTS', label: 'Alertas', description: 'Avisos da Via Media sobre a sua conta.', optional: false },
  { code: 'BLOCKS', label: 'Bloqueios', description: 'Bloqueio ou suspensão da conta.', optional: false },
]

const ruleViolation = (detail: string) => new Problem(422, 'Regra de negócio não cumprida', detail, 'domain_rule_violation')

function preferencesOf(u: User): NotificationPreference[] {
  const optional: Partial<Record<NotificationTopic, boolean>> = { NEW_CAMPAIGNS: u.notifyNewCampaigns ?? true, MARKETING: u.notifyMarketing ?? true }
  return TOPICS.map((t) => ({ ...t, enabled: optional[t.code] ?? true }))
}

function mfaOf(u: User): MfaStatus {
  const enabled = isPlatformTeam(u) || !!u.mfaEnabled
  return { enabled, required: enabled, configured: enabled, pendingSetup: false, verifiedInCurrentSession: enabled, changedAt: null }
}

function exportOf(u: User) {
  const d = getDb()
  const independent = u.roles.includes('INDEPENDENT_DRIVER')
  const o = org(u.orgId)
  return {
    generatedAt: nowIso(),
    profile: {
      name: u.name,
      email: u.email,
      phone: u.phone,
      taxNumber: u.nif ?? null,
      ownCarIban: u.iban ?? null,
      organizationName: o.name,
      organizationType: o.type,
      status: u.status,
      notifyNewCampaigns: u.notifyNewCampaigns ?? true,
      notifyMarketing: u.notifyMarketing ?? true,
      createdAt: u.createdAt,
      lastLoginAt: null,
    },
    vehicles: d.vehicles
      .filter((v) => v.driverId === u.id || (independent && v.ownerOrgId === u.orgId))
      .map((v) => ({
        plate: v.plate,
        brand: v.brand,
        model: v.model,
        manufactureYear: v.year,
        district: v.district,
        municipality: v.municipality,
        status: v.status,
        createdAt: v.createdAt,
      })),
    campaigns: d.cvs
      .filter((cv) => cv.driverId === u.id || (independent && cv.orgId === u.orgId))
      .map((cv) => ({ campaignTitle: cv.campaignTitle, plate: cv.plate, status: cv.status })),
    payments: d.payouts.filter((p) => independent && p.beneficiaryOrgId === u.orgId).map((p) => ({ source: 'CAMPAIGN', amount: p.amount, status: p.status })),
    consents: [],
  }
}

export const profileHandlers = [
  route.put('/me/contact', ({ user, body }) => {
    const contact = { name: String(body.name ?? ''), phone: String(body.phone ?? '') }
    const errors = contactProblems(contact)
    if (Object.keys(errors).length) throw badRequest('Corrija os campos assinalados.', errors)
    const { code, national } = phoneParts(contact.phone)
    user.name = contact.name.trim()
    user.phone = joinPhone(code, national).replace(/\s+/g, '')
    audit(user.name, 'profile.contact', `user/${user.id}`, null, { name: user.name })
    return toCurrentUser(user)
  }),

  route.get('/me/security/mfa', ({ user }) => mfaOf(user)),

  route.put('/me/security/mfa', ({ user, body }) => {
    if (body.enabled === false && isPlatformTeam(user)) throw ruleViolation('O segundo fator é obrigatório para a equipa da Via Media.')
    user.mfaEnabled = !!body.enabled
    return mfaOf(user)
  }),

  /** Termina todas as sessões, incluindo a atual (como na API real). */
  route.post('/me/security/sessions/revoke', () => {
    setSession(null)
    return new Raw(new HttpResponse(null, { status: 204 }))
  }),

  route.get('/me/notification-preferences', ({ user }) => preferencesOf(user)),

  route.put('/me/notification-preferences', ({ user, body }) => {
    const errors: Record<string, string> = {}
    if (typeof body.newCampaigns !== 'boolean') errors.newCampaigns = 'Indique se quer receber os avisos de novas campanhas.'
    if (typeof body.marketing !== 'boolean') errors.marketing = 'Indique se quer receber os avisos de marketing.'
    if (Object.keys(errors).length) throw badRequest('Corrija os campos assinalados.', errors)
    user.notifyNewCampaigns = body.newCampaigns
    user.notifyMarketing = body.marketing
    return preferencesOf(user)
  }),

  route.get('/me/data-export', ({ user }) => {
    const name = `via-media-os-meus-dados-${nowIso().slice(0, 10)}.json`
    return new Raw(
      new HttpResponse(JSON.stringify(exportOf(user), null, 2), {
        headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${name}"` },
      }),
    )
  }),

  route.post('/me/account-closure', ({ user, body }) => {
    if (body.confirmed !== true)
      throw badRequest('Corrija os campos assinalados.', { confirmed: 'Confirme que quer encerrar a conta: o acesso e os dados pessoais deixam de existir.' })
    if (!canCloseAccount(user)) throw ruleViolation('A conta da equipa da Via Media é encerrada pela administração.')
    const refusals = closureRefusals(getDb(), user)
    if (refusals.length) throw ruleViolation(refusals.join(' '))
    user.status = 'CLOSED'
    user.name = 'Conta encerrada'
    user.email = `encerrada-${user.id}@conta-encerrada.invalid`
    user.phone = ''
    user.iban = null
    audit('Conta encerrada', 'profile.close', `user/${user.id}`, null, null)
    setSession(null)
    return new Raw(new HttpResponse(null, { status: 204 }))
  }),
]
