import type { AccountReview, AdminOverview, AdminVehicleRow, CampaignFinanceRow, CatalogExtra, PricingRules, Role, UberCategory } from '@/shared/api/types'
import { DOC_KIND } from '@/shared/lib/format'
import { isEmail, isPostalCode, phoneProblem } from '@/shared/lib/fields'
import { categoriesFor, modelCategories, setCatalogExtra } from '@/shared/lib/vehicleCatalog'
import { audit, flushAudit, getDb, notify, nowIso, toCampaignVehicle, usersOfOrg } from '../db'
import { verifyChain } from '../domain/audit'
import { DEFAULT_PRICING_RULES } from '../domain/pricing'
import { refreshVehicleStatus, settleStaleChecks } from './fleet'
import { activeWarning, alertsOf, sendAlert } from './alerts'
import { effectivePerms, isTeam, teamRoleOf } from '../domain/team'
import { financeInsights, signupFunnel } from '../domain/insights'
import { badRequest, conflict, find, requireRoles, route } from './http'

const ADMIN = ['PLATFORM_ADMIN', 'PLATFORM_OPS'] as const

const round = (n: number) => Math.round(n * 100) / 100

/** O que aconteceu há pouco na plataforma, a partir dos próprios registos (não só da auditoria). */
function recentActivity(): AdminOverview['recent'] {
  const d = getDb()
  const now = nowIso()
  const short = (t: string) => t.split(' — ').pop() ?? t
  const eur = (n: number) => `${n.toFixed(2).replace('.', ',')} €`
  const out: AdminOverview['recent'] = []
  for (const p of d.payouts)
    for (const h of p.history) {
      const who = p.beneficiaryName
      const camp = `${short(p.campaignTitle)}, prestação ${p.installment}`
      if (h.status === 'INVOICE_UPLOADED') out.push({ at: h.at, actor: h.by, text: `enviou o recibo (${camp})`, area: 'Pagamentos' })
      else if (h.status === 'INVOICE_VALID') out.push({ at: h.at, actor: h.by, text: `conferiu o recibo de ${who} (${camp})`, area: 'Pagamentos' })
      else if (h.status === 'REJECTED') out.push({ at: h.at, actor: h.by, text: `recusou o recibo de ${who} (${camp})`, area: 'Pagamentos' })
      else if (h.status === 'PAID') out.push({ at: h.at, actor: h.by, text: `pagou ${eur(p.amount + p.vatAmount)} a ${who} (${camp})`, area: 'Pagamentos' })
    }
  for (const r of d.receivables)
    if (r.status === 'PAID' && r.paidAt)
      out.push({ at: r.paidAt, actor: r.fromName, text: `pagou ${eur(r.amount)} a ${r.toName} (${short(r.campaignTitle)})`, area: 'Pagamentos' })
  for (const c of d.campaigns)
    if (c.publishedAt) out.push({ at: c.publishedAt, actor: c.agencyName, text: `publicou a campanha ${c.title}`, area: 'Campanhas' })
  for (const i of d.incidents)
    out.push({ at: i.createdAt, actor: i.reporterName, text: `reportou um incidente em ${i.plate} (${short(i.campaignTitle)})`, area: 'Operação' })
  for (const w of d.withdrawals)
    out.push({
      at: (w as { createdAt?: string }).createdAt ?? '',
      actor: w.userName,
      text: `desistiu da campanha ${short(w.campaignTitle)} (${w.plate})`,
      area: 'Operação',
    })
  for (const o of d.orgs)
    if (o.approval === 'PENDING' && (o as { createdAt?: string }).createdAt)
      out.push({ at: (o as { createdAt?: string }).createdAt!, actor: o.name, text: 'criou uma conta e espera validação', area: 'Contas' })
  return out
    .filter((e) => e.at && e.at <= now)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8)
}

/** Os últimos n meses (AAAA-MM), do mais antigo ao atual. */
function lastMonths(n: number) {
  const now = new Date(nowIso())
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - 1 - i), 1))
    return d.toISOString().slice(0, 7)
  })
}

const TEAM_ROLES: Role[] = ['PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE']

const ALL_CATS: UberCategory[] = ['STANDARD', 'GREEN', 'PLUS', 'COMFORT', 'BLACK']
/** As categorias da lista da Uber válidas de um pedido, pela ordem de sempre. */
const cleanCats = (raw: unknown): UberCategory[] => (Array.isArray(raw) ? ALL_CATS.filter((c) => raw.includes(c)) : [])

/** Marca, modelo e as categorias que faz; sem nenhuma categoria não é um modelo aceite. */
function cleanModel(raw: unknown): CatalogExtra {
  const b = (raw ?? {}) as { brand?: unknown; model?: unknown; categories?: unknown }
  const brand = String(b.brand ?? '').trim()
  const model = String(b.model ?? '').trim()
  const fields: Record<string, string> = {}
  if (!brand) fields.brand = 'Indique a marca.'
  if (!model) fields.model = 'Indique o modelo.'
  const categories = cleanCats(b.categories)
  if (!categories.length) fields.categories = 'Marque pelo menos uma categoria.'
  if (Object.keys(fields).length) throw badRequest('Verifique os campos.', fields)
  return { brand, model, categories }
}

function upsertModel(m: CatalogExtra) {
  const d = getDb()
  d.catalogExtra = [...d.catalogExtra.filter((x) => !(x.brand.toLowerCase() === m.brand.toLowerCase() && x.model.toLowerCase() === m.model.toLowerCase())), m]
  setCatalogExtra(d.catalogExtra)
}

export const adminHandlers = [
  route.get('/admin/overview', ({ user }) => {
    requireRoles(user, ...ADMIN, 'PLATFORM_FINANCE')
    const d = getDb()
    const byStatus: Record<string, number> = {}
    for (const c of d.campaigns) byStatus[c.status] = (byStatus[c.status] ?? 0) + 1
    const toPlatform = d.receivables.filter((r) => r.leg === 'AGENCY_TO_PLATFORM')
    const open = toPlatform.filter((r) => r.status !== 'PAID')
    const viaMedia = d.payouts.filter((p) => p.paidBy === 'VIA_MEDIA')
    const alerts: AdminOverview['alerts'] = []
    const overdue = open.filter((r) => r.status === 'OVERDUE')
    if (overdue.length) alerts.push({ level: 'error', message: `${overdue.length} pagamento(s) de empresas em atraso` })
    const flagged = d.photos.filter((p) => p.flagged)
    if (flagged.length) alerts.push({ level: 'warn', message: `${flagged.length} fotografia(s) marcadas para revisão` })
    // Motorista em campanha com a partilha de localização desligada: os km deixam de contar.
    const gpsOff = d.cvs.filter((cv) => cv.status === 'ACTIVE' && cv.driverId && d.tracking[cv.driverId]?.consent === false)
    if (gpsOff.length)
      alerts.push({
        level: 'warn',
        message: `${gpsOff.length} motorista(s) em campanha com a localização desligada: ${gpsOff.map((cv) => cv.plate).join(', ')}`,
      })
    const overview: AdminOverview = {
      pendingAccounts: d.orgs.filter((o) => o.approval === 'PENDING').length,
      vehicleRequests: d.vehicleRequests.filter((r) => r.status === 'PENDING').length,
      catalogUpdatedAt: d.catalogUpdatedAt,
      pendingIban: d.orgs.filter((o) => o.approval === 'APPROVED' && o.ibanRequest?.status === 'PENDING').length,
      pendingChanges: d.changeRequests.filter((x) => x.status === 'PENDING').length,
      pendingDocuments: d.documents.filter((x) => x.status === 'MANUAL_REVIEW').length,
      receiptsToCheck: viaMedia.filter((p) => p.status === 'INVOICE_UPLOADED').length,
      readyForBatch: viaMedia.filter((p) => p.status === 'APPROVED' && !p.batchId).length,
      toConfirm: open.filter((r) => r.declaredPaidAt).length,
      openIncidents: d.incidents.filter((i) => i.status === 'OPEN').length,
      pendingWithdrawals: d.withdrawals.filter((w) => w.status === 'PENDING').length,
      toReceive: open.reduce((s, r) => s + r.amount, 0),
      toReceiveByCampaign: [...open]
        .sort((a, b) => a.dueOn.localeCompare(b.dueOn))
        .map((r) => ({ title: r.campaignTitle, amount: r.amount, dueOn: r.dueOn, status: r.status })),
      campaignsByStatus: byStatus,
      alerts,
      kpis: {
        platformFee: round(d.campaigns.filter((c) => !['DRAFT', 'CANCELLED'].includes(c.status)).reduce((s, c) => s + (c.quote?.platformFee ?? 0), 0)),
        received: round(toPlatform.filter((r) => r.status === 'PAID').reduce((s, r) => s + r.amount, 0)),
        overdue: overdue.length,
        toPay: round(
          viaMedia.filter((p) => ['INVOICE_UPLOADED', 'INVOICE_VALID', 'APPROVED'].includes(p.status)).reduce((s, p) => s + p.amount + p.vatAmount, 0),
        ),
        paidOut: round(viaMedia.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount + p.vatAmount, 0)),
        activeCampaigns: d.campaigns.filter((c) => ['INSTALLING', 'ACTIVE', 'REMOVING'].includes(c.status)).length,
        vehiclesOnRoad: d.cvs.filter((cv) => ['INSTALLED', 'ACTIVE'].includes(cv.status)).length,
        // Os problemas que a Via Media vê: é uma das partes, ou pediram-lhe ajuda.
        openProblems: [
          ...viaMedia.map((p) => p.issue),
          ...toPlatform.map((r) => r.issue),
          ...d.payouts.filter((p) => p.paidBy !== 'VIA_MEDIA').map((p) => (p.issue?.escalatedAt ? p.issue : null)),
          ...d.receivables.filter((r) => r.leg !== 'AGENCY_TO_PLATFORM').map((r) => (r.issue?.escalatedAt ? r.issue : null)),
          ...Object.values(d.repasseIssues ?? {}).map((i) => (i?.escalatedAt ? i : null)),
        ].filter((i) => i && !i.resolvedAt).length,
      },
      monthly: lastMonths(6).map((month) => ({
        month,
        brands: round(
          d.receivables.filter((r) => r.leg === 'BRAND_TO_AGENCY' && r.status === 'PAID' && r.paidAt?.slice(0, 7) === month).reduce((s, r) => s + r.amount, 0),
        ),
        participants: round(d.payouts.filter((p) => p.status === 'PAID' && p.paidAt?.slice(0, 7) === month).reduce((s, p) => s + p.amount + p.vatAmount, 0)),
      })),
      accounts: (['AGENCY', 'ADVERTISER', 'FLEET', 'INDEPENDENT', 'INSTALLER_COMPANY'] as const).map((type) => ({
        type,
        count: d.orgs.filter((o) => o.type === type && o.approval !== 'PENDING' && o.approval !== 'REJECTED').length,
      })),
      recent: recentActivity(),
      finance: user.roles.some((r) => r === 'PLATFORM_ADMIN' || r === 'PLATFORM_FINANCE') ? financeInsights(d) : undefined,
      funnel: { ALL: signupFunnel(d, 'ALL'), FLEET: signupFunnel(d, 'FLEET'), INDEPENDENT: signupFunnel(d, 'INDEPENDENT'), AGENCY: signupFunnel(d, 'AGENCY') },
    }
    return overview
  }),

  // --- validação das contas: quem ativa uma conta nova é a administração da Via Media -------------------
  route.get('/admin/accounts', ({ user }) => {
    requireRoles(user, ...ADMIN)
    settleStaleChecks()
    const d = getDb()
    return d.orgs
      .filter((o) => o.approval === 'PENDING')
      .map((o): AccountReview => {
        const u = d.users.find((x) => x.orgId === o.id)
        return {
          org: o,
          responsible: u ? { name: u.name, email: u.email, phone: u.phone, role: u.roles[0] } : null,
          documents: d.documents.filter((x) => x.orgId === o.id && !('pendingUpload' in x)),
          vehicles: d.vehicles.filter((v) => v.ownerOrgId === o.id),
        }
      })
  }),

  route.post('/admin/accounts/:id/decision', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const o = find(getDb().orgs, params.id, 'Conta')
    if (o.approval !== 'PENDING') throw conflict('Esta conta já foi analisada.')
    const note = String(body.note ?? '').trim()
    if (!body.approve && !note) throw badRequest('Indique o motivo da recusa.')
    o.approval = body.approve ? 'APPROVED' : 'REJECTED'
    o.approvalNote = note || undefined
    // O IBAN do cadastro é conferido com a conta.
    if (body.approve && o.ibanRequest?.status === 'PENDING') {
      o.iban = o.ibanRequest.iban
      o.ibanProofName = o.ibanRequest.proofName
      o.ibanRequest = null
    }
    notify(
      usersOfOrg(o.id),
      body.approve ? 'Conta ativada' : 'Conta recusada',
      body.approve ? 'A Via Media validou os seus dados: a conta já pode operar.' : note,
      null,
    )
    audit(user.name, 'account.decision', `organization/${o.id}`, { approval: 'PENDING' }, { approval: o.approval, note })
    return o
  }),

  route.get('/admin/iban-requests', ({ user }) => {
    requireRoles(user, ...ADMIN)
    return getDb().orgs.filter((o) => o.approval === 'APPROVED' && o.ibanRequest?.status === 'PENDING')
  }),

  /** Dado sensível: o IBAN novo só vale depois de conferido o comprovativo, ou o dinheiro pode ir para outra pessoa. */
  route.post('/admin/iban-requests/:id/decision', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const d = getDb()
    const o = find(d.orgs, params.id, 'Conta')
    if (o.ibanRequest?.status !== 'PENDING') throw conflict('Este pedido já foi analisado.')
    const note = String(body.note ?? '').trim()
    if (!body.approve && !note) throw badRequest('Indique o motivo da recusa.')
    const before = o.iban
    if (body.approve) {
      o.iban = o.ibanRequest.iban
      o.ibanProofName = o.ibanRequest.proofName
      o.ibanRequest = null
      for (const p of d.payouts) if (p.beneficiaryOrgId === o.id && !p.batchId && p.status !== 'PAID') p.iban = o.iban
    } else o.ibanRequest = { ...o.ibanRequest, status: 'REJECTED', note }
    notify(usersOfOrg(o.id), body.approve ? 'IBAN validado' : 'IBAN recusado', body.approve ? 'O novo IBAN já vale para os próximos pagamentos.' : note, null)
    audit(user.name, 'iban.decision', `organization/${o.id}`, { iban: before }, { iban: o.iban, approve: !!body.approve, note })
    return o
  }),

  route.get('/admin/change-requests', ({ user }) => {
    requireRoles(user, ...ADMIN)
    return [...getDb().changeRequests].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }),

  route.post('/admin/change-requests/:id/resolve', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const r = find(getDb().changeRequests, params.id, 'Pedido')
    r.status = 'DONE'
    r.resolution = String(body.note ?? '').trim() || 'Pedido tratado pela Via Media.'
    notify([r.userId], 'Pedido de alteração tratado', r.resolution, '/driver/profile')
    audit(user.name, 'change_request.resolve', `change_request/${r.id}`, { status: 'PENDING' }, { status: 'DONE' })
    return r
  }),

  /** O que a Via Media tem a receber por campanha. */
  route.get('/admin/campaign-finance', ({ user }) => {
    requireRoles(user, ...ADMIN, 'PLATFORM_FINANCE')
    const d = getDb()
    return d.campaigns
      .filter((c) => c.status !== 'DRAFT')
      .map((c): CampaignFinanceRow => ({
        campaignId: c.id,
        title: `${c.advertiserName.split(',')[0]} — ${c.title}`,
        agencyName: c.agencyName,
        agencyIsBrand: !!d.orgs.find((o) => o.id === c.agencyOrgId)?.directBrand,
        status: c.status,
        paymentBy: c.paymentBy,
        vehiclesConfirmed: c.vehiclesConfirmed,
        vehiclesRequired: c.vehiclesRequired,
        platformFee: c.quote?.platformFee ?? 0,
        receivable: (() => {
          const legs = d.receivables.filter((r) => r.campaignId === c.id && r.leg === 'AGENCY_TO_PLATFORM')
          return legs.find((r) => r.status !== 'PAID') ?? legs[legs.length - 1] ?? null
        })(),
      }))
  }),

  route.get('/admin/documents', ({ user, url }) => {
    requireRoles(user, ...ADMIN)
    settleStaleChecks()
    const statuses = (url.searchParams.get('status') ?? 'MANUAL_REVIEW,REJECTED,VERIFYING,UPLOADED').split(',')
    return getDb()
      .documents.filter((x) => statuses.includes(x.status) && !('pendingUpload' in x))
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
  }),

  route.post('/admin/documents/:id/decision', ({ user, params, body }) => {
    requireRoles(user, ...ADMIN)
    const doc = find(getDb().documents, params.id, 'Documento')
    // A administração pode decidir à mão também enquanto a verificação automática não acaba.
    if (!['MANUAL_REVIEW', 'REJECTED', 'UPLOADED', 'VERIFYING'].includes(doc.status)) throw badRequest('Este documento já foi aprovado.')
    const before = doc.status
    doc.status = body.approve ? 'APPROVED' : 'REJECTED'
    doc.reviewNote = body.note
    if (doc.ownerType === 'VEHICLE') refreshVehicleStatus(doc.ownerId)
    notify(
      usersOfOrg(doc.orgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER', 'AGENCY_ADMIN']),
      body.approve ? 'Documento aprovado' : 'Documento rejeitado',
      `${doc.ownerLabel}: ${DOC_KIND[doc.kind]}${body.note ? ` — ${body.note}` : ''}.`,
      null,
    )
    audit(user.name, 'document.review', `document/${doc.id}`, { status: before }, { status: doc.status, note: body.note })
    return doc
  }),

  route.get('/admin/users', ({ user }) => {
    requireRoles(user, ...ADMIN, 'PLATFORM_FINANCE')
    const d = getDb()
    return d.users.map((u) => ({
      ...u,
      orgName: d.orgs.find((o) => o.id === u.orgId)?.name ?? '—',
      reputation: d.orgs.find((o) => o.id === u.orgId)?.reputation ?? null,
      warning: activeWarning(u.id)?.reason ?? null,
      ...(isTeam(u) ? { teamRoleId: teamRoleOf(u)?.id, effectivePerms: effectivePerms(u) } : {}),
    }))
  }),

  /** A administração corrige os dados de uma conta (empresa ou independente), na ficha da conta em Utilizadores. */
  route.put('/admin/organizations/:id', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const o = find(getDb().orgs, params.id, 'Conta')
    const name = String(body.name ?? '').trim()
    const email = String(body.email ?? '').trim()
    const address = String(body.address ?? '').trim()
    const postalCode = String(body.postalCode ?? '').trim()
    const errors: Record<string, string> = {}
    if (name.length < 2) errors.name = 'Indique o nome.'
    if (!isEmail(email)) errors.email = 'Indique um e-mail válido.'
    if (postalCode && !isPostalCode(postalCode)) errors.postalCode = 'Código postal no formato 1234-567.'
    if (Object.keys(errors).length) throw badRequest('Verifique os dados da conta.', errors)
    const before = { name: o.name, email: o.email, address: o.address, postalCode: o.postalCode }
    Object.assign(o, { name, email, address, postalCode: postalCode || undefined })
    audit(user.name, 'organization.update', `organization/${o.id}`, before, { name, email, address, postalCode })
    return o
  }),

  /** A administração corrige os dados de um utilizador e, na equipa da Via Media, os acessos (níveis de acesso). */
  route.put('/admin/users/:id', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const d = getDb()
    const target = find(d.users, params.id, 'Utilizador')
    const name = String(body.name ?? '').trim()
    const email = String(body.email ?? '').trim()
    const phone = String(body.phone ?? '').trim()
    const errors: Record<string, string> = {}
    if (name.length < 3) errors.name = 'Indique o nome.'
    if (!isEmail(email)) errors.email = 'Indique um e-mail válido.'
    else if (d.users.some((u) => u.id !== target.id && u.email.toLowerCase() === email.toLowerCase())) errors.email = 'Já existe uma conta com este e-mail.'
    const phoneError = phoneProblem(phone)
    if (phoneError) errors.phone = phoneError
    // O tipo de conta (agência, frota, motorista…) não muda; na equipa, mudam os acessos.
    let roles = target.roles
    if (target.roles.some((r) => TEAM_ROLES.includes(r)) && Array.isArray(body.roles)) {
      roles = TEAM_ROLES.filter((r) => body.roles.includes(r))
      if (!roles.length) errors.roles = 'Escolha pelo menos um acesso.'
      else if (target.id === user.id && !roles.includes('PLATFORM_ADMIN')) errors.roles = 'Não pode tirar a si próprio o acesso de administração.'
    }
    if (Object.keys(errors).length) throw badRequest('Verifique os dados do utilizador.', errors)
    const before = { name: target.name, email: target.email, phone: target.phone, roles: target.roles }
    Object.assign(target, { name, email, phone, roles })
    audit(user.name, 'user.update', `user/${target.id}`, before, { name, email, phone, roles })
    return target
  }),

  route.post('/admin/users/:id/status', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const d = getDb()
    const target = find(d.users, params.id, 'Utilizador')
    if (target.id === user.id) throw badRequest('Não pode alterar a sua própria conta.')
    if (!['ACTIVE', 'SUSPENDED', 'BLOCKED'].includes(body.status)) throw badRequest('Estado inválido.')
    if (body.status !== 'ACTIVE' && !String(body.reason ?? '').trim()) throw badRequest('Indique o motivo.')
    const before = target.status
    target.status = body.status
    target.statusReason = body.reason
    // Bloqueio revoga todas as sessões na hora (Redis + Keycloak na API real).
    if (body.status !== 'ACTIVE' && !d.revokedSessions.includes(target.id)) d.revokedSessions.push(target.id)
    if (body.status === 'ACTIVE') {
      d.revokedSessions = d.revokedSessions.filter((x) => x !== target.id)
      // Reativar encerra o bloqueio registado em Alertas e bloqueios.
      for (const a of alertsOf(d))
        if (a.userId === target.id && a.kind === 'BLOCK' && a.active)
          Object.assign(a, { active: false, closedNote: body.reason || 'Conta reativada', closedAt: nowIso() })
    }
    audit(user.name, 'user.status', `user/${target.id}`, { status: before }, { status: target.status, reason: body.reason })
    return target
  }),

  // --- lista de veículos: atualização mensal e pedidos de inclusão ------------------------------------
  /** Inclui a marca e o modelo pedidos, com as categorias que fazem (a idade do carro conta à parte). */
  route.post('/admin/vehicle-requests/:id/decision', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const d = getDb()
    const r = find(d.vehicleRequests, params.id, 'Pedido')
    if (r.status !== 'PENDING') throw conflict('Este pedido já foi tratado.')
    const note = String(body.note ?? '').trim()
    if (body.add) {
      const categories = cleanCats(body.categories)
      if (!categories.length) throw badRequest('Marque pelo menos uma categoria.')
      d.catalogExtra = [...d.catalogExtra.filter((x) => !(x.brand === r.brand && x.model === r.model)), { brand: r.brand, model: r.model, categories }]
      setCatalogExtra(d.catalogExtra)
      r.status = 'ADDED'
      r.categories = categoriesFor(r.brand, r.model, r.year)
    } else {
      if (!note) throw badRequest('Indique o motivo.')
      r.status = 'REJECTED'
    }
    r.resolution = note || undefined
    notify(
      usersOfOrg(r.orgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER']),
      body.add ? 'Carro incluído na lista' : 'Pedido de inclusão recusado',
      body.add ? `${r.brand} ${r.model} já está na lista: pode registar o veículo.` : `${r.brand} ${r.model}: ${note}`,
      null,
    )
    audit(user.name, 'vehicle_request.decision', `vehicle_request/${r.id}`, { status: 'PENDING' }, { status: r.status, note })
    return r
  }),

  /** Regra interna: a cópia da lista da Uber é atualizada uma vez por mês. */
  route.post('/admin/vehicle-catalog/updated', ({ user }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const d = getDb()
    const before = d.catalogUpdatedAt
    d.catalogUpdatedAt = nowIso().slice(0, 10)
    d.catalogReminderAt = null
    audit(user.name, 'vehicle_catalog.updated', 'vehicle_catalog', { updatedAt: before }, { updatedAt: d.catalogUpdatedAt })
    return { updatedAt: d.catalogUpdatedAt, extra: d.catalogExtra }
  }),

  /** Incluir ou corrigir um modelo à mão, sem esperar por um pedido. */
  route.post('/admin/vehicle-catalog/models', ({ user, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const d = getDb()
    const m = cleanModel(body)
    const before = modelCategories(m.brand, m.model)
    upsertModel(m)
    audit(user.name, 'vehicle_catalog.model', `vehicle_catalog/${m.brand} ${m.model}`, before.length ? { categories: before } : null, {
      categories: m.categories,
    })
    return { updatedAt: d.catalogUpdatedAt, extra: d.catalogExtra }
  }),

  /** Mudanças vindas do CSV da Uber: só as que a equipa escolheu depois de comparar. */
  route.post('/admin/vehicle-catalog/import', ({ user, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const d = getDb()
    const rows: unknown[] = Array.isArray(body?.rows) ? body.rows : []
    const list = rows.map(cleanModel)
    list.forEach(upsertModel)
    const before = d.catalogUpdatedAt
    d.catalogUpdatedAt = nowIso().slice(0, 10)
    d.catalogReminderAt = null
    audit(user.name, 'vehicle_catalog.import', 'vehicle_catalog', { updatedAt: before }, { updatedAt: d.catalogUpdatedAt, models: list.length })
    return { updatedAt: d.catalogUpdatedAt, extra: d.catalogExtra }
  }),

  /** Pacote de serviços da empresa de publicidade: vale para as campanhas que ela publicar a partir de agora. */
  route.put('/admin/organizations/:id/package', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN', 'PLATFORM_FINANCE')
    const o = find(getDb().orgs, params.id, 'Empresa')
    if (o.type !== 'AGENCY') throw badRequest('Só as empresas de publicidade têm pacote de serviços.')
    if (!['WITH_PAYMENTS', 'PLATFORM_ONLY'].includes(body.servicePackage)) throw badRequest('Pacote inválido.')
    const before = o.servicePackage
    o.servicePackage = body.servicePackage
    for (const c of getDb().campaigns)
      if (c.agencyOrgId === o.id && c.status === 'DRAFT') c.paymentBy = o.servicePackage === 'PLATFORM_ONLY' ? 'AGENCY' : 'VIA_MEDIA'
    notify(
      usersOfOrg(o.id),
      'Pacote de serviços',
      o.servicePackage === 'WITH_PAYMENTS'
        ? 'A Via Media passa a fazer os pagamentos aos participantes das suas campanhas.'
        : 'Passa a pagar diretamente aos participantes das suas campanhas.',
      '/agency/payments',
    )
    audit(user.name, 'organization.package', `organization/${o.id}`, { servicePackage: before }, { servicePackage: o.servicePackage })
    return o
  }),

  /** Ficheiro XML de pagamentos em A pagar: só para a empresa de publicidade em que a Via Media o ligar. */
  route.put('/admin/organizations/:id/payment-file', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN', 'PLATFORM_FINANCE')
    const o = find(getDb().orgs, params.id, 'Empresa')
    if (o.type !== 'AGENCY') throw badRequest('Só as empresas de publicidade geram o ficheiro XML.')
    const before = !!o.paymentFile
    o.paymentFile = !!body.enabled
    audit(user.name, 'organization.payment_file', `organization/${o.id}`, { paymentFile: before }, { paymentFile: o.paymentFile })
    return o
  }),

  route.get('/admin/withdrawals', ({ user }) => {
    requireRoles(user, ...ADMIN)
    return [...getDb().withdrawals].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }),

  route.post('/admin/withdrawals/:id/decision', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const d = getDb()
    const w = find(d.withdrawals, params.id)
    if (!['ACCEPTED', 'WARNED', 'BLOCKED'].includes(body.decision)) throw badRequest('Decisão inválida.')
    if (w.status !== 'PENDING') throw conflict('Esta desistência já foi decidida.')
    const note = String(body.note ?? '').trim()
    if (body.decision === 'ACCEPTED') notify([w.userId], 'Justificação aceite', note || w.campaignTitle, null)
    else {
      // O alerta e o bloqueio ficam registados em Problemas › Alertas e bloqueios, com a mensagem e o recurso.
      const reason = note || 'Desistência sem justificação suficiente'
      const deadline = new Date(Date.parse(nowIso()) + 15 * 86_400_000).toISOString().slice(0, 10)
      sendAlert(user, {
        userId: w.userId,
        kind: body.decision === 'BLOCKED' ? 'BLOCK' : 'WARNING',
        reason,
        deadline: body.decision === 'BLOCKED' ? null : deadline,
        message:
          body.decision === 'BLOCKED'
            ? `Olá ${w.userName}, a sua conta foi bloqueada por desistência da campanha ${w.campaignTitle} sem justificação suficiente. Pode entrar para ver o histórico e os pagamentos pendentes, e recorrer desta decisão.`
            : `Olá ${w.userName}, a desistência da campanha ${w.campaignTitle} ficou registada sem justificação suficiente (${reason}). Se voltar a acontecer, a conta pode ser bloqueada. Pode recorrer desta decisão.`,
      })
    }
    w.status = body.decision
    w.decisionNote = note || undefined
    audit(user.name, 'withdrawal.decision', `withdrawal/${w.id}`, { status: 'PENDING' }, { status: w.status, note: body.note })
    return w
  }),

  route.post('/incidents/:id/resolve', ({ user, params, body }) => {
    requireRoles(user, ...ADMIN)
    const d = getDb()
    const inc = find(d.incidents, params.id)
    inc.status = 'RESOLVED'
    inc.resolution = body.resolution
    const cv = d.cvs.find((x) => x.id === inc.campaignVehicleId)
    if (cv?.status === 'INCIDENT') {
      cv.status = body.resume === false ? 'REMOVED' : 'ACTIVE'
      cv.statusChangedAt = nowIso()
      if (cv.status === 'REMOVED') {
        cv.removedAt = nowIso()
        const claimDays = d.campaigns.find((c) => c.id === cv.campaignId)?.claimDays
        cv.claimDeadline = claimDays ? new Date(Date.parse(nowIso()) + claimDays * 86_400_000).toISOString() : null
      }
    }
    audit(user.name, 'incident.resolve', `incident/${inc.id}`, { status: 'OPEN' }, { status: 'RESOLVED', resolution: body.resolution })
    return inc
  }),

  /** Todos os carros registados, com a conta, o motorista, os documentos e a campanha em que estão. */
  route.get('/admin/vehicles', ({ user }) => {
    requireRoles(user, ...ADMIN)
    const d = getDb()
    const done = ['COMPLETED', 'RELEASED', 'NO_SHOW', 'REJECTED_DAMAGE']
    return d.vehicles
      .map((v): AdminVehicleRow => {
        const org = d.orgs.find((o) => o.id === v.ownerOrgId)
        const docs = d.documents.filter((x) => x.ownerType === 'VEHICLE' && x.ownerId === v.id)
        const cv = d.cvs.find((c) => c.vehicleId === v.id && !done.includes(c.status))
        const c = cv ? toCampaignVehicle(cv) : null
        return {
          id: v.id,
          plate: v.plate,
          brand: v.brand,
          model: v.model,
          year: v.year,
          categories: v.categories,
          district: v.district,
          municipality: v.municipality,
          status: v.status,
          orgId: v.ownerOrgId,
          orgName: org?.name ?? '—',
          orgType: org?.type ?? 'FLEET',
          driverName: v.driverName ?? null,
          docs: {
            total: docs.length,
            approved: docs.filter((x) => x.status === 'APPROVED').length,
            toReview: docs.filter((x) => ['UPLOADED', 'VERIFYING', 'MANUAL_REVIEW'].includes(x.status)).length,
            rejected: docs.filter((x) => x.status === 'REJECTED').length,
          },
          campaign: c ? { id: c.campaignId, title: c.campaignTitle, status: c.status } : null,
          createdAt: v.createdAt,
        }
      })
      .sort((a, b) => a.plate.localeCompare(b.plate))
  }),

  route.get('/admin/campaign-vehicles', ({ user }) => {
    requireRoles(user, ...ADMIN)
    return getDb().cvs.map(toCampaignVehicle)
  }),

  route.get('/admin/pricing-rules', ({ user }) => {
    requireRoles(user, ...ADMIN, 'PLATFORM_FINANCE')
    const p = getDb().pricing
    return {
      ...p,
      basePerMonth: { ...DEFAULT_PRICING_RULES.basePerMonth, ...p.basePerMonth },
      applicationFactor: Object.fromEntries(
        Object.keys(DEFAULT_PRICING_RULES.applicationFactor).map((k) => [
          k,
          (p.applicationFactor as Record<string, number>)[k] ?? DEFAULT_PRICING_RULES.applicationFactor[k as keyof PricingRules['applicationFactor']],
        ]),
      ) as PricingRules['applicationFactor'],
    }
  }),

  route.put('/admin/pricing-rules', ({ user, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN', 'PLATFORM_FINANCE')
    const d = getDb()
    const next = body as PricingRules
    const nums = [
      ...Object.values(next.basePerMonth),
      ...Object.values(next.cityFactor),
      ...Object.values(next.applicationFactor),
      ...Object.values(next.sizeFactor),
      next.platformFeePct,
    ]
    if (nums.some((n) => !(Number(n) > 0))) throw badRequest('Todos os valores têm de ser positivos.')
    const before = d.pricing
    d.pricing = next
    audit(user.name, 'pricing.update', 'pricing_rule/default', before, next)
    return d.pricing
  }),

  route.get('/admin/audit', async ({ user, url }) => {
    requireRoles(user, ...ADMIN, 'PLATFORM_FINANCE')
    await flushAudit()
    const limit = Number(url.searchParams.get('limit') ?? 200)
    return [...getDb().audit].sort((a, b) => b.seq - a.seq).slice(0, limit)
  }),

  route.get('/admin/audit/verify', async ({ user }) => {
    requireRoles(user, ...ADMIN, 'PLATFORM_FINANCE')
    await flushAudit()
    return verifyChain(getDb().audit)
  }),
]
