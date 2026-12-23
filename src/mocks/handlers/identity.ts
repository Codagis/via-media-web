import type { BecomeIndependentInput, Company, CurrentUser, DriverProfile, Organization, Persona, Role, User } from '@/shared/api/types'
import { CONFIRM_RULE, date } from '@/shared/lib/format'
import { installmentDates } from '../domain/payout'
import { compactIban, isEmail, phoneProblem } from '@/shared/lib/fields'
import { companySchema } from '@/shared/lib/company'
import { uploadNameFor } from '@/shared/lib/fileStore'
import {
  audit,
  clockUndoCount,
  getDb,
  newId,
  notify,
  nowIso,
  nowMs,
  org,
  persist,
  platformUsers,
  popClockUndo,
  pushClockUndo,
  setDb,
  setSession,
  usersOfOrg,
} from '../db'
import { isValidIban, isValidNif } from '../domain/fiscal'
import { PERSONA_IDS } from '../seed'
import { registerJob, runScheduler } from '../scheduler'
import { OCCUPYING } from '../domain/stateMachine'
import { addVehicle, checkVehicle, driverPayments, requestDriverIban } from './fleet'
import { accountStatusOf } from '../domain/accounts'
import { badRequest, conflict, find, forbidden, hasRole, Problem, Raw, requireRoles, route } from './http'
import { inboxOf, pageProblems } from '../domain/notifications'
import { DEFAULT_PAGE_SIZE } from '@/shared/api/client'
import { HttpResponse } from 'msw'
import { effectivePerms, isTeam, teamRoleOf } from '../domain/team'

export function toCurrentUser(u: User): CurrentUser {
  const o = org(u.orgId)
  // As marcas clientes veem a área com a marca branca da empresa de publicidade.
  const whiteLabel = (o.agencyOrgId ? org(o.agencyOrgId).whiteLabel : o.whiteLabel) ?? null
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    orgId: o.id,
    orgName: o.name,
    orgType: o.type,
    roles: u.roles,
    approval: o.approval,
    approvalNote: o.approval === 'REJECTED' ? (o.approvalNote ?? null) : null,
    directBrand: !!o.directBrand,
    whiteLabel,
    status: u.status,
    statusReason: u.statusReason ?? null,
    termsAcceptanceRequired: !!u.termsAcceptanceRequired,
    phone: u.phone,
    ...(isTeam(u)
      ? { perms: effectivePerms(u), teamRole: u.perms ? `${teamRoleOf(u)?.name ?? 'Cargo'} (personalizado)` : (teamRoleOf(u)?.name ?? 'Personalizado') }
      : {}),
  }
}

/** Quem responde pela conta: só estes pedem nova análise depois de uma recusa. */
const ACCOUNT_HOLDERS = ['AGENCY_ADMIN', 'FLEET_MANAGER', 'INDEPENDENT_DRIVER', 'ADVERTISER_USER'] as const

const profileOf = (u: User): DriverProfile => ({
  name: u.name,
  email: u.email,
  phone: u.phone,
  nif: u.nif ?? (u.roles.includes('INDEPENDENT_DRIVER') ? org(u.orgId).nif : ''),
  ...(u.roles.includes('INDEPENDENT_DRIVER') ? { vatRegime: org(u.orgId).vatRegime ?? 'NORMAL' } : {}),
})

export function checkProfile(body: Partial<DriverProfile>, ownId: string | null, nifRequired: boolean) {
  const p: DriverProfile = {
    name: String(body.name ?? '').trim(),
    email: String(body.email ?? '').trim(),
    phone: String(body.phone ?? '').trim(),
    nif: String(body.nif ?? '').replace(/\D/g, ''),
  }
  const errors: Record<string, string> = {}
  if (p.name.length < 2) errors.name = 'Indique o nome completo.'
  if (!isEmail(p.email)) errors.email = 'E-mail inválido.'
  else if (getDb().users.some((u) => u.id !== ownId && u.email.toLowerCase() === p.email.toLowerCase())) errors.email = 'Já existe uma conta com este e-mail.'
  if (phoneProblem(p.phone)) errors.phone = phoneProblem(p.phone)
  if (p.nif ? !isValidNif(p.nif) : nifRequired) errors.nif = p.nif ? 'NIF inválido.' : 'Obrigatório para emitir o recibo verde.'
  return { profile: p, errors }
}

const DONE_CV = ['COMPLETED', 'RELEASED', 'NO_SHOW', 'REJECTED_DAMAGE']

/**
 * A campanha em que o carro ainda está, até à data de fim. Depois do fim (remoção e prazo de reclamação), a
 * participação continua a ser da frota, mas o carro já pode mudar de conta.
 */
function runningCampaignOf(vehicleId: string) {
  const d = getDb()
  return d.cvs
    .filter((cv) => cv.vehicleId === vehicleId && OCCUPYING.includes(cv.status))
    .map((cv) => d.campaigns.find((c) => c.id === cv.campaignId)!)
    .filter((c) => ['OPEN', 'FILLED', 'INSTALLING', 'ACTIVE'].includes(c.status))
    .sort((a, b) => b.endsOn.localeCompare(a.endsOn))[0]
}

/**
 * O motorista de frota passa a independente: a conta nova fica à espera da validação da Via Media, com o IBAN por
 * conferir. O carro próprio vai com ele; os carros da frota que conduzia ficam sem motorista, e a frota é avisada.
 */
function convertToIndependent(user: User, input: BecomeIndependentInput, ownCarId: string | null) {
  const d = getDb()
  const fleet = org(user.orgId)
  const now = nowIso()
  const o: Organization = {
    id: newId(),
    type: 'INDEPENDENT',
    name: user.name,
    nif: input.nif,
    email: user.email,
    address: '',
    approval: 'PENDING',
    iban: null,
    ibanProofName: null,
    ibanRequest: { iban: input.iban, proofName: input.ibanProofName, requestedAt: now, status: 'PENDING' },
    vatRegime: input.vatRegime,
    managerName: user.name,
    managerEmail: user.email,
    managerPhone: user.phone,
    paymentModel: 'DIRECT',
    reputation: 80,
    createdAt: now,
  }
  d.orgs.push(o)
  const left: string[] = []
  for (const v of d.vehicles.filter((x) => x.driverId === user.id && x.ownerOrgId === fleet.id)) {
    if (v.id === ownCarId) {
      v.ownerOrgId = o.id
      continue
    }
    v.driverId = null
    v.driverName = null
    left.push(v.plate)
    for (const cv of d.cvs) if (cv.vehicleId === v.id && !DONE_CV.includes(cv.status)) Object.assign(cv, { driverId: null, driverName: null })
  }
  if (!ownCarId && input.vehicle) addVehicle(o.id, user, input.vehicle)
  Object.assign(user, {
    orgId: o.id,
    roles: ['INDEPENDENT_DRIVER'],
    nif: input.nif,
    ownCar: undefined,
    monthlyAmount: undefined,
    iban: undefined,
    ibanProofName: undefined,
    ibanStatus: undefined,
    ibanNote: undefined,
  })
  for (const r of d.changeRequests)
    if (r.userId === user.id && r.status === 'PENDING' && r.target === 'INDEPENDENT')
      Object.assign(r, { status: 'DONE', resolution: 'Passou a motorista independente pelo próprio cadastro.' })
  notify(
    usersOfOrg(fleet.id, ['FLEET_MANAGER']),
    'Motorista saiu da frota',
    `${user.name} passou a motorista independente.${left.length ? ` ${left.join(', ')} ficou sem motorista: atribua outro em Motoristas.` : ''}${ownCarId ? ' O carro próprio foi com ele.' : ''}`,
    '/fleet/drivers',
  )
  notify(
    platformUsers('PLATFORM_ADMIN'),
    'Conta para validar',
    `${user.name} passou de motorista de frota (${fleet.name}) a motorista independente.`,
    '/admin/accounts',
  )
  audit(user.name, 'driver.become_independent', `user/${user.id}`, { orgId: fleet.id, roles: ['FLEET_DRIVER'] }, { orgId: o.id, roles: ['INDEPENDENT_DRIVER'] })
}

/** No fim da campanha em que o carro próprio estava, a passagem marcada acontece sozinha. */
function applyDueConversions() {
  const d = getDb()
  for (const c of [...(d.pendingConversions ?? [])]) {
    const user = d.users.find((u) => u.id === c.userId)
    if (user && runningCampaignOf(c.vehicleId) && user.roles.includes('FLEET_DRIVER')) continue
    d.pendingConversions = d.pendingConversions.filter((x) => x.id !== c.id)
    if (!user || !user.roles.includes('FLEET_DRIVER')) continue
    convertToIndependent(user, c.input, c.vehicleId)
    notify(
      [user.id],
      'Já é motorista independente',
      `"${c.campaignTitle}" terminou: a conta passou a independente e o carro veio consigo. A Via Media vai validar os dados.`,
      '/driver/profile',
    )
  }
}
registerJob(applyDueConversions)

function validProfile(body: Partial<DriverProfile>, ownId: string | null, nifRequired: boolean): DriverProfile {
  const { profile, errors } = checkProfile(body, ownId, nifRequired)
  if (Object.keys(errors).length) throw badRequest('Verifique os dados.', errors)
  return profile
}

function pendingInvitation(token: string) {
  const inv = getDb().invitations.find((i) => i.link.endsWith(`/convite/${token}`))
  if (!inv) throw new Problem(404, 'Convite não encontrado', 'Este link de convite não existe.', 'not_found')
  if (inv.status === 'PENDING' && Date.parse(inv.expiresAt) < nowMs()) inv.status = 'EXPIRED'
  if (inv.status === 'EXPIRED') throw conflict('Este link expirou. Peça um novo à frota.', 'invitation_expired')
  if (inv.status === 'ACCEPTED') throw conflict('Este convite já foi usado. Entre com a sua conta.', 'invitation_used')
  return inv
}

const PERSONA_TEXT: Record<string, string> = {
  [PERSONA_IDS.brand]: 'Quem contrata: acompanha as campanhas e paga à agência.',
  [PERSONA_IDS.agency]: 'Cria as campanhas, recebe da marca e paga à frota, ao independente ou à Via Media.',
  [PERSONA_IDS.admin]: 'Via Media: valida contas e documentos, recebe da agência e paga à frota e ao independente.',
  [PERSONA_IDS.fleet]: 'Inscreve o carro da frota (e, às vezes, o da Marta), envia a fatura-recibo e faz o repasse à Marta.',
  [PERSONA_IDS.fleetDriver]: 'Conduz o carro da frota (AA-12-BC): vê a instalação e liga o GPS. Não recebe pelo sistema.',
  [PERSONA_IDS.independent]: 'Carro próprio (MA-01-RT), associada à Lisboa TVDE: entra sozinha (recebe direto) ou pela frota (recebe o repasse).',
  [PERSONA_IDS.installer]: 'Aplica e remove o vinil: fotos antes e depois, danos e baixa de cada carro.',
}

/** A senha de demonstração: vale para todas as contas que ainda não definiram outra em "Esqueci a senha". */
export const DEMO_PASSWORD = 'viamedia2026'

/** Códigos de entrada à espera de confirmação (só em memória: um recarregar pede outro). */
const pendingCodes = new Map<string, { userId: string; code: string; expires: number; tries: number }>()
/** Tentativas falhadas por e-mail: à quinta, a conta fica 15 minutos sem poder tentar. */
const failures = new Map<string, { count: number; until: number }>()

/** A agência e a Via Media mexem em dinheiro e em dados de todos: entram com um segundo passo. */
const needsCode = (u: User) => u.roles.some((r) => ['PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE', 'AGENCY_ADMIN'].includes(r))

const maskEmail = (e: string) =>
  e.replace(/^(.)(.*)(@.*)$/, (_, a: string, mid: string, dom: string) => `${a}${'•'.repeat(Math.max(2, Math.min(mid.length, 6)))}${dom}`)

function enterAs(u: User, method: string) {
  const d = getDb()
  // Bloqueada entra, mas só vê a tela de conta bloqueada (histórico, pendentes e recurso).
  if (u.status === 'SUSPENDED') throw new Problem(403, 'Conta suspensa', u.statusReason, 'ACCOUNT_SUSPENDED')
  d.revokedSessions = d.revokedSessions.filter((x) => x !== u.id)
  setSession(u.id)
  audit(u.name, 'auth.login', `user/${u.id}`, null, { method })
  return toCurrentUser(u)
}

const COMPANY_ROLES: Role[] = ['AGENCY_ADMIN', 'FLEET_MANAGER', 'ADVERTISER_USER']

/** A empresa como a API a devolve: o NIF em `taxNumber` e os IBAN mascarados (só a frota os tem). */
function companyOf(o: Organization): Company {
  const masked = (iban: string) => `PT•••• ${iban.slice(-4)}`
  const request = o.type === 'FLEET' ? o.ibanRequest : null
  return {
    id: o.id,
    type: o.type,
    name: o.name,
    taxNumber: o.nif,
    email: o.email,
    address: o.address || null,
    postalCode: o.postalCode ?? null,
    district: o.district ?? null,
    municipality: o.municipality ?? null,
    managerName: o.managerName || null,
    managerEmail: o.managerEmail || null,
    managerPhone: o.managerPhone || null,
    approval: o.approval,
    approvalNote: o.approvalNote ?? null,
    iban: o.type === 'FLEET' && o.iban ? masked(o.iban) : null,
    createdAt: o.createdAt,
    ibanRequest: request && {
      id: o.id,
      iban: masked(request.iban),
      status: request.status,
      note: request.note ?? null,
      proofSent: !!request.proofName,
      requestedAt: request.requestedAt,
    },
  }
}

export const identityHandlers = [
  route.post(
    '/auth/login',
    ({ body }) => {
      const email = String(body?.email ?? '')
        .trim()
        .toLowerCase()
      const password = String(body?.password ?? '')
      const fields: Record<string, string> = {}
      if (!isEmail(email)) fields.email = 'Indique um e-mail válido.'
      if (!password) fields.password = 'Indique a senha.'
      if (Object.keys(fields).length) throw badRequest('Verifique os campos.', fields)
      const lock = failures.get(email)
      if (lock && lock.until > Date.now())
        throw new Problem(429, 'Demasiadas tentativas', 'Por segurança, espere 15 minutos ou use "Esqueci a senha".', 'TOO_MANY_ATTEMPTS')
      const u = getDb().users.find((x) => x.email.toLowerCase() === email)
      if (!u || password !== (u.demoPassword ?? DEMO_PASSWORD)) {
        const count = (lock?.count ?? 0) + 1
        failures.set(email, { count, until: count >= 5 ? Date.now() + 15 * 60_000 : 0 })
        // A mesma mensagem com e sem conta: não se revela que e-mails existem.
        throw new Problem(
          401,
          'E-mail ou senha incorretos',
          count >= 3 && count < 5 ? `Mais ${5 - count} tentativa${5 - count === 1 ? '' : 's'} e o acesso fica bloqueado 15 minutos.` : undefined,
          'BAD_CREDENTIALS',
        )
      }
      failures.delete(email)
      if (!needsCode(u)) return { step: 'DONE', user: enterAs(u, 'password') }
      // Bloqueada entra, mas só vê a tela de conta bloqueada (histórico, pendentes e recurso).
      if (u.status === 'SUSPENDED') throw new Problem(403, 'Conta suspensa', u.statusReason, 'ACCOUNT_SUSPENDED')
      const ticket = newId()
      const code = String(Math.floor(100000 + Math.random() * 900000))
      pendingCodes.set(ticket, { userId: u.id, code, expires: Date.now() + 10 * 60_000, tries: 0 })
      return { step: 'CODE', ticket, sentTo: maskEmail(u.email), demoCode: code }
    },
    { auth: false },
  ),

  route.post(
    '/auth/login/code',
    ({ body }) => {
      const p = pendingCodes.get(String(body?.ticket ?? ''))
      if (!p || p.expires < Date.now()) throw new Problem(410, 'O código expirou', 'Volte atrás e entre outra vez para receber um código novo.', 'CODE_EXPIRED')
      if (String(body?.code ?? '').trim() !== p.code) {
        p.tries++
        if (p.tries >= 5) pendingCodes.delete(String(body.ticket))
        throw badRequest('Código incorreto.', { code: p.tries >= 5 ? 'Código errado 5 vezes: volte atrás e entre outra vez.' : 'O código não está certo.' })
      }
      pendingCodes.delete(String(body.ticket))
      return enterAs(find(getDb().users, p.userId, 'Utilizador'), 'password+code')
    },
    { auth: false },
  ),

  route.post(
    '/auth/password-reset',
    ({ body }) => {
      const email = String(body?.email ?? '')
        .trim()
        .toLowerCase()
      if (!isEmail(email)) throw badRequest('Verifique os campos.', { email: 'Indique um e-mail válido.' })
      const u = getDb().users.find((x) => x.email.toLowerCase() === email)
      // A resposta é igual com e sem conta; na demonstração devolve o link que seguiria por e-mail.
      return { demoLink: u ? `/entrar/nova-senha/${encodeURIComponent(btoa(u.id))}` : null }
    },
    { auth: false },
  ),

  route.post(
    '/auth/password-reset/confirm',
    ({ body }) => {
      let id = ''
      try {
        id = atob(decodeURIComponent(String(body?.token ?? '')))
      } catch {
        id = ''
      }
      const u = getDb().users.find((x) => x.id === id)
      if (!u) throw new Problem(410, 'Link inválido ou expirado', 'Peça um link novo em "Esqueci a senha".', 'RESET_EXPIRED')
      const password = String(body?.password ?? '')
      if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
        throw badRequest('Verifique os campos.', { password: 'Pelo menos 10 caracteres, com letras e números.' })
      u.demoPassword = password
      failures.delete(u.email.toLowerCase())
      persist()
      audit(u.name, 'auth.password_reset', `user/${u.id}`, null, null)
      return { email: u.email }
    },
    { auth: false },
  ),

  route.get(
    '/mock/personas',
    () => {
      const d = getDb()
      const fixed = Object.values(PERSONA_IDS).map((id): Persona => {
        const u = d.users.find((x) => x.id === id)!
        return { userId: u.id, name: u.name, email: u.email, orgName: org(u.orgId).name, role: u.roles[0], description: PERSONA_TEXT[id] }
      })
      const created = d.users
        .filter((u) => u.signedUp)
        .map((u): Persona => ({
          userId: u.id,
          name: u.name,
          email: u.email,
          orgName: org(u.orgId).name,
          role: u.roles[0],
          description: org(u.orgId).approval === 'PENDING' ? 'Conta nova, à espera da validação da Via Media.' : 'Conta criada nesta demonstração.',
        }))
      return [...fixed, ...created]
    },
    { auth: false },
  ),

  route.post(
    '/mock/login',
    ({ body }) => {
      const d = getDb()
      return enterAs(find(d.users, body?.userId, 'Utilizador'), 'demo')
    },
    { auth: false },
  ),

  route.post(
    '/auth/logout',
    () => {
      setSession(null)
      return { ok: true }
    },
    { auth: false },
  ),

  route.get('/me', ({ user }) => toCurrentUser(user), { allowBlocked: true }),

  /** Estado da conta (T-00.05): a validação e o que falta enviar. */
  route.get('/me/account-status', ({ user }) => accountStatusOf(getDb(), user.orgId), { allowBlocked: true }),

  /** Conta recusada, depois de corrigir os dados: volta a `PENDING` e entra de novo em «Validar contas». */
  route.post('/organizations/current/resubmission', ({ user }) => {
    requireRoles(user, ...ACCOUNT_HOLDERS)
    const o = org(user.orgId)
    if (o.approval !== 'REJECTED')
      throw new Problem(422, 'Regra de negócio não cumprida', 'Só uma conta recusada pode pedir nova análise.', 'domain_rule_violation')
    o.approval = 'PENDING'
    o.approvalNote = undefined
    notify(
      [...platformUsers('PLATFORM_ADMIN'), ...platformUsers('PLATFORM_OPS')],
      'Conta reenviada para análise',
      `${o.name} corrigiu os dados e pediu uma nova análise.`,
      '/admin/accounts',
    )
    audit(user.name, 'account.resubmit', `organization/${o.id}`, { approval: 'REJECTED' }, { approval: 'PENDING' })
    persist()
    return accountStatusOf(getDb(), o.id)
  }),

  /** Aceite da versão em vigor dos termos de uso e da política de privacidade. */
  route.post(
    '/me/terms-acceptance',
    ({ user, body }) => {
      if (body?.acceptedTerms !== true)
        throw badRequest('Verifique os dados assinalados.', { acceptedTerms: 'Aceite os termos de uso e a política de privacidade para continuar.' })
      const u = getDb().users.find((x) => x.id === user.id)!
      if (u.termsAcceptanceRequired) {
        u.termsAcceptanceRequired = false
        audit(user.name, 'terms.accept', `user/${u.id}`, null, { acceptedAt: nowIso() })
        persist()
      }
      return null
    },
    { allowBlocked: true },
  ),

  route.get('/me/profile', ({ user }) => {
    requireRoles(user, 'FLEET_DRIVER', 'INDEPENDENT_DRIVER')
    return profileOf(user)
  }),

  route.put('/me/profile', ({ user, body }) => {
    requireRoles(user, 'FLEET_DRIVER', 'INDEPENDENT_DRIVER')
    const d = getDb()
    const p = validProfile(body, user.id, hasRole(user, 'INDEPENDENT_DRIVER'))
    Object.assign(user, p)
    for (const v of d.vehicles) if (v.driverId === user.id) v.driverName = p.name
    for (const cv of d.cvs) if (cv.driverId === user.id) cv.driverName = p.name
    // O independente é a própria conta de recebimento: nome, NIF e e-mail são os mesmos.
    if (hasRole(user, 'INDEPENDENT_DRIVER'))
      Object.assign(org(user.orgId), { name: p.name, nif: p.nif, email: p.email, vatRegime: body.vatRegime === 'EXEMPT' ? 'EXEMPT' : 'NORMAL' })
    audit(user.name, 'profile.update', `user/${user.id}`, null, { name: p.name })
    return profileOf(user)
  }),

  /** Motorista de frota com carro próprio: o IBAN dos repasses, validado pela frota. */
  route.post('/me/driver-iban', ({ user, body }) => {
    requireRoles(user, 'FLEET_DRIVER')
    if (!user.ownCar) throw conflict('Só os motoristas com carro próprio recebem da frota.')
    requestDriverIban(user, String(body.iban ?? ''), String(body.proofName ?? '').trim())
    return {
      ownCar: user.ownCar,
      iban: user.iban ?? null,
      ibanProofName: user.ibanProofName ?? null,
      ibanStatus: user.ibanStatus ?? null,
      ibanNote: user.ibanNote,
    }
  }),

  route.get('/me/driver-account', ({ user }) => {
    requireRoles(user, 'FLEET_DRIVER')
    return {
      ownCar: !!user.ownCar,
      iban: user.iban ?? null,
      ibanProofName: user.ibanProofName ?? null,
      ibanStatus: user.ibanStatus ?? null,
      ibanNote: user.ibanNote,
      // Só aparece se a frota usar a área de repasses da Via Media.
      payments: user.ownCar && org(user.orgId).payoutTracking ? driverPayments(user.orgId).filter((x) => x.driverId === user.id) : null,
    }
  }),

  route.get('/me/change-request', ({ user }) => {
    requireRoles(user, 'FLEET_DRIVER')
    return (
      getDb()
        .changeRequests.filter((x) => x.userId === user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
    )
  }),

  route.get('/me/invites', ({ user }) => {
    requireRoles(user, 'FLEET_DRIVER', 'INDEPENDENT_DRIVER')
    const d = getDb()
    return {
      fleet: d.fleetInvites.filter((i) => i.userId === user.id && i.status === 'PENDING'),
      // Com o valor que a frota lhe paga por mês nessa campanha, se já o indicou.
      campaigns: d.campaignInvites
        .filter((i) => i.userId === user.id && i.status === 'PENDING')
        .map((i) => ({ ...i, rate: d.driverPayoutRates[`${i.fleetOrgId}:${i.campaignId}`] ?? null })),
    }
  }),

  /**
   * Mudar de frota (motorista de frota) ou trabalhar também com ela (independente). Ao mudar, os carros da frota
   * antiga ficam sem motorista e o carro próprio vai com ele, se não estiver numa campanha a decorrer.
   */
  route.post('/me/fleet-invites/:id/answer', ({ user, params, body }) => {
    const d = getDb()
    const inv = find(d.fleetInvites, params.id, 'Convite')
    if (inv.userId !== user.id) throw forbidden()
    if (inv.status !== 'PENDING') throw conflict('Este convite já foi respondido.')
    const managers = usersOfOrg(inv.fleetOrgId, ['FLEET_MANAGER'])
    if (!body.accept) {
      Object.assign(inv, { status: 'DECLINED', answeredAt: nowIso() })
      notify(managers, 'Convite recusado', `${user.name} recusou o convite da frota.`, '/fleet/drivers')
      return inv
    }
    if (inv.kind === 'LINK') {
      requireRoles(user, 'INDEPENDENT_DRIVER')
      d.fleetLinks.push({ fleetOrgId: inv.fleetOrgId, independentOrgId: user.orgId, userId: user.id, since: nowIso() })
      Object.assign(inv, { status: 'ACCEPTED', answeredAt: nowIso() })
      notify(managers, 'Independente associado', `${user.name} aceitou trabalhar com a frota: já o pode convidar para campanhas.`, '/fleet/drivers')
      audit(user.name, 'fleet_link.accept', `user/${user.id}`, null, { fleet: inv.fleetName })
      return inv
    }
    requireRoles(user, 'FLEET_DRIVER')
    const old = org(user.orgId)
    const ownCar = user.ownCar ? d.vehicles.find((v) => v.ownerOrgId === old.id && v.driverId === user.id) : undefined
    const busy = ownCar && runningCampaignOf(ownCar.id)
    if (busy) throw conflict(`O seu carro ${ownCar!.plate} está em "${busy.title}" até ${date(busy.endsOn)}: aceite o convite depois do fim da campanha.`)
    const left: string[] = []
    for (const v of d.vehicles.filter((x) => x.driverId === user.id && x.ownerOrgId === old.id)) {
      if (v.id === ownCar?.id) {
        v.ownerOrgId = inv.fleetOrgId
        continue
      }
      Object.assign(v, { driverId: null, driverName: null })
      left.push(v.plate)
      for (const cv of d.cvs) if (cv.vehicleId === v.id && !DONE_CV.includes(cv.status)) Object.assign(cv, { driverId: null, driverName: null })
    }
    // Na frota nova, o IBAN dos repasses volta a ser conferido por ela.
    Object.assign(user, { orgId: inv.fleetOrgId, ...(user.ownCar && user.iban ? { ibanStatus: 'PENDING' } : {}) })
    Object.assign(inv, { status: 'ACCEPTED', answeredAt: nowIso() })
    for (const other of d.fleetInvites)
      if (other.userId === user.id && other.status === 'PENDING' && other.kind === 'TRANSFER')
        Object.assign(other, { status: 'DECLINED', answeredAt: nowIso() })
    notify(
      usersOfOrg(old.id, ['FLEET_MANAGER']),
      'Motorista saiu da frota',
      `${user.name} mudou de frota.${left.length ? ` ${left.join(', ')} ficou sem motorista: atribua outro em Motoristas.` : ''}`,
      '/fleet/drivers',
    )
    notify(
      managers,
      'Motorista entrou na frota',
      `${user.name} aceitou o convite e já está na sua frota${ownCar ? `, com o carro ${ownCar.plate}` : ': atribua-lhe a matrícula em Motoristas'}.`,
      '/fleet/drivers',
    )
    audit(user.name, 'fleet_invite.transfer.accept', `user/${user.id}`, { orgId: old.id }, { orgId: inv.fleetOrgId })
    return inv
  }),

  route.get('/me/independent-conversion', ({ user }) => {
    requireRoles(user, 'FLEET_DRIVER')
    const c = (getDb().pendingConversions ?? []).find((x) => x.userId === user.id)
    return c ? { campaignTitle: c.campaignTitle, until: c.until } : null
  }),

  /**
   * Passei a independente: o motorista completa o que falta (NIF, IVA, IBAN e o carro) e a conta muda logo, à espera
   * da validação da Via Media. Com o carro próprio numa campanha em curso, a mudança fica marcada para o fim dela.
   */
  route.post('/me/become-independent', ({ user, body }) => {
    requireRoles(user, 'FLEET_DRIVER')
    const d = getDb()
    if ((d.pendingConversions ?? []).some((x) => x.userId === user.id)) throw conflict('A passagem a independente já está marcada.')
    const ownCar = user.ownCar ? (d.vehicles.find((v) => v.ownerOrgId === user.orgId && v.driverId === user.id) ?? null) : null
    const bringCar = !!ownCar && body.bringOwnCar !== false
    const errors: Record<string, string> = {}
    const nif = String(body.nif ?? '').replace(/\D/g, '')
    if (!isValidNif(nif)) errors.nif = nif ? 'NIF inválido.' : 'Obrigatório para emitir o recibo verde.'
    else if (d.orgs.some((o) => o.type === 'INDEPENDENT' && o.nif === nif)) errors.nif = 'Já existe um motorista independente com este NIF.'
    if (!['EXEMPT', 'NORMAL'].includes(body.vatRegime)) errors.vatRegime = 'Indique se está isento de IVA ou no regime normal.'
    const iban = compactIban(String(body.iban ?? ''))
    if (!isValidIban(iban)) errors.iban = 'IBAN inválido: confira as letras e os algarismos.'
    const ibanProofName = String(body.ibanProofName ?? '').trim()
    if (!ibanProofName) errors.ibanProofName = 'Anexe o comprovativo bancário.'
    if (!bringCar) Object.assign(errors, checkVehicle(body.vehicle ?? {}))
    if (Object.keys(errors).length) throw badRequest('Verifique os dados.', errors)
    const input: BecomeIndependentInput = {
      nif,
      vatRegime: body.vatRegime,
      iban,
      ibanProofName,
      bringOwnCar: bringCar,
      vehicle: bringCar ? null : body.vehicle,
    }
    const last = bringCar ? runningCampaignOf(ownCar!.id) : undefined
    if (last) {
      d.pendingConversions = [
        ...(d.pendingConversions ?? []),
        { id: newId(), userId: user.id, input, vehicleId: ownCar!.id, campaignTitle: last.title, until: last.endsOn, createdAt: nowIso() },
      ]
      notify(
        usersOfOrg(user.orgId, ['FLEET_MANAGER']),
        'Motorista vai sair da frota',
        `${user.name} passa a motorista independente no fim de "${last.title}" (${date(last.endsOn)}) e leva o carro ${ownCar!.plate}.`,
        '/fleet/drivers',
      )
      audit(user.name, 'driver.become_independent.scheduled', `user/${user.id}`, null, { until: last.endsOn })
      return { scheduled: true, campaignTitle: last.title, until: last.endsOn }
    }
    convertToIndependent(user, input, bringCar ? ownCar!.id : null)
    return { scheduled: false, campaignTitle: null, until: null }
  }),

  /** O motorista comprou carro próprio ou abriu empresa: pede a mudança, e a Via Media trata dela. */
  route.post('/me/change-request', ({ user, body }) => {
    requireRoles(user, 'FLEET_DRIVER')
    const d = getDb()
    if (!['INDEPENDENT', 'FLEET'].includes(body.target)) throw badRequest('Escolha para o que quer mudar.')
    if (d.changeRequests.some((x) => x.userId === user.id && x.status === 'PENDING')) throw conflict('Já tem um pedido em análise.')
    const request = {
      id: newId(),
      userId: user.id,
      userName: user.name,
      orgName: org(user.orgId).name,
      target: body.target,
      note: String(body.note ?? '').trim(),
      status: 'PENDING' as const,
      createdAt: nowIso(),
    }
    d.changeRequests.push(request)
    notify(
      platformUsers('PLATFORM_ADMIN'),
      'Pedido de alteração de motorista',
      `${user.name} quer passar a ${body.target === 'FLEET' ? 'frota' : 'motorista independente'}.`,
      '/admin/accounts',
    )
    audit(user.name, 'change_request.create', `change_request/${request.id}`, null, { target: body.target })
    return request
  }),

  route.get(
    '/invitations/:token',
    ({ params }) => {
      const inv = pendingInvitation(params.token)
      return { fleetName: org(inv.fleetOrgId).name, contact: inv.contact }
    },
    { auth: false },
  ),

  route.post(
    '/invitations/:token/accept',
    ({ params, body }) => {
      const inv = pendingInvitation(params.token)
      const p = validProfile({ ...body, nif: '' }, null, false)
      // Como na API: com carro próprio, o IBAN fica PENDING para a frota validar; o comprovativo envia-se depois de entrar.
      const ownCar = !!body.ownCar
      const iban = compactIban(String(body.iban ?? ''))
      if (ownCar && !isValidIban(iban)) throw badRequest('Verifique o IBAN.', { iban: 'IBAN inválido: confira as letras e os algarismos.' })
      const { vatRegime: _vat, ...profile } = p
      void _vat
      const driver: User = {
        id: newId(),
        orgId: inv.fleetOrgId,
        ...profile,
        roles: ['FLEET_DRIVER'],
        status: 'ACTIVE',
        createdAt: nowIso(),
        signedUp: true,
        ownCar,
      }
      if (ownCar) Object.assign(driver, { iban, ibanProofName: null, ibanStatus: 'PENDING' })
      getDb().users.push(driver)
      inv.status = 'ACCEPTED'
      notify(
        usersOfOrg(inv.fleetOrgId, ['FLEET_MANAGER']),
        'Novo motorista na frota',
        `${driver.name} criou a conta pelo convite. Atribua-lhe um veículo.`,
        '/fleet/drivers',
      )
      audit(driver.name, 'invitation.accept', `invitation/${inv.id}`, { status: 'PENDING' }, { status: 'ACCEPTED' })
      // Sem sessão, como na API: a pessoa define a senha pelo e-mail e só depois entra.
      return { organizationId: inv.fleetOrgId, approval: 'APPROVED', activationEmail: driver.email }
    },
    { auth: false },
  ),

  // --- dados da empresa (T-01.05) ---------------------------------------------------------------------
  route.get('/organizations/current/company', ({ user }) => {
    requireRoles(user, ...COMPANY_ROLES)
    return companyOf(org(user.orgId))
  }),

  route.put('/organizations/current/company', ({ user, body }) => {
    requireRoles(user, ...COMPANY_ROLES)
    const o = org(user.orgId)
    const parsed = companySchema.safeParse(body)
    if (!parsed.success) {
      const errors: Record<string, string> = {}
      for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message
      throw badRequest('Há campos com valores inválidos.', errors)
    }
    const c = parsed.data
    if (getDb().orgs.some((x) => x.id !== o.id && x.email.toLowerCase() === c.email.toLowerCase()))
      throw new Problem(422, 'Regra de negócio não cumprida', 'Verifique os dados assinalados.', 'domain_rule_violation', {
        email: 'Já existe uma conta com este e-mail.',
      })
    const before = { name: o.name, email: o.email, address: o.address, managerName: o.managerName }
    Object.assign(o, c)
    audit(user.name, 'organization.update', `organization/${o.id}`, before, { name: o.name, email: o.email, address: o.address, managerName: o.managerName })
    return companyOf(o)
  }),

  /** IBAN novo da frota: sempre com comprovativo, e só vale depois de a Via Media o conferir. */
  route.post('/organizations/current/iban-requests', ({ user, body }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const o = org(user.orgId)
    const iban = compactIban(String(body.iban ?? ''))
    const proofFileId = String(body.proofFileId ?? '')
    const errors: Record<string, string> = {}
    if (!iban) errors.iban = 'Indique o IBAN.'
    if (!proofFileId) errors.proofFileId = 'Anexe o comprovativo bancário.'
    if (Object.keys(errors).length) throw badRequest('Há campos com valores inválidos.', errors)
    const refuse = (message: string) =>
      new Problem(422, 'Regra de negócio não cumprida', 'Verifique os dados assinalados.', 'domain_rule_violation', { iban: message })
    if (!isValidIban(iban)) throw refuse('IBAN inválido: confira as letras e os algarismos.')
    if (iban === compactIban(o.iban ?? '')) throw refuse('Este IBAN já é o IBAN validado da conta.')
    if (o.ibanRequest?.status === 'PENDING') throw conflict('Já há um pedido de alteração do IBAN por validar. Aguarde a decisão da Via Media.')
    const proofName = uploadNameFor(proofFileId) ?? 'comprovativo_bancario.pdf'
    o.ibanRequest = { iban, proofName, requestedAt: nowIso(), status: 'PENDING' }
    notify(platformUsers('PLATFORM_ADMIN'), 'IBAN para validar', `${o.name} enviou um IBAN novo com comprovativo bancário.`, '/admin/accounts')
    audit(user.name, 'iban.request', `organization/${o.id}`, { iban: o.iban }, { requested: iban, proofName })
    return companyOf(o).ibanRequest
  }),

  route.get('/me/organization', ({ user }) => org(user.orgId)),

  route.put('/me/organization', ({ user, body }) => {
    requireRoles(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER', 'AGENCY_ADMIN')
    const o = org(user.orgId)
    const before = {
      installDefaults: o.installDefaults,
      whiteLabel: o.whiteLabel,
    }
    if (body.installDefaults) {
      requireRoles(user, 'AGENCY_ADMIN')
      const { doesRemoval, removalConditions, claimDays, damagePolicy } = body.installDefaults
      if (claimDays !== null && (!Number.isInteger(claimDays) || claimDays < 1 || claimDays > 365))
        throw badRequest('Prazo de reclamação inválido.', { claimDays: 'Entre 1 e 365 dias, ou vazio para não ter prazo.' })
      o.installDefaults = {
        doesRemoval: !!doesRemoval,
        removalConditions: String(removalConditions ?? '').trim(),
        claimDays,
        damagePolicy: damagePolicy === 'INSTALLER_DECIDES' ? 'INSTALLER_DECIDES' : 'DO_NOT_APPLY',
      }
    }
    if (body.whiteLabel !== undefined) {
      requireRoles(user, 'AGENCY_ADMIN')
      o.whiteLabel = body.whiteLabel ?? undefined
    }
    if (body.payoutTracking !== undefined) {
      requireRoles(user, 'FLEET_MANAGER')
      o.payoutTracking = !!body.payoutTracking
    }
    audit(user.name, 'organization.update', `organization/${o.id}`, before, {
      installDefaults: o.installDefaults,
      whiteLabel: o.whiteLabel,
    })
    return o
  }),

  /** IBAN novo: sempre com comprovativo bancário, e só vale depois de a administração conferir. */
  route.post('/me/organization/iban', ({ user, body }) => {
    requireRoles(user, 'INDEPENDENT_DRIVER')
    const o = org(user.orgId)
    const iban = compactIban(String(body.iban ?? ''))
    const proofName = String(body.proofName ?? '').trim()
    const errors: Record<string, string> = {}
    if (!isValidIban(iban)) errors.iban = 'IBAN inválido (verificação mod 97).'
    if (!proofName) errors.proofName = 'Anexe o comprovativo bancário.'
    if (Object.keys(errors).length) throw badRequest('Verifique o IBAN e o comprovativo.', errors)
    o.ibanRequest = { iban, proofName, requestedAt: nowIso(), status: 'PENDING' }
    notify(platformUsers('PLATFORM_ADMIN'), 'IBAN para validar', `${o.name} enviou um IBAN novo com comprovativo bancário.`, '/admin/accounts')
    audit(user.name, 'iban.request', `organization/${o.id}`, { iban: o.iban }, { requested: iban, proofName })
    persist()
    return o
  }),

  route.get(
    '/notifications',
    ({ user, url }) => {
      const page = Number(url.searchParams.get('page') ?? 0)
      const size = Number(url.searchParams.get('size') ?? DEFAULT_PAGE_SIZE)
      const problems = pageProblems(page, size)
      if (Object.keys(problems).length) throw badRequest('Há campos com valores inválidos.', problems)
      const mine = getDb().notifications.filter((n) => n.userId === user.id)
      return inboxOf(mine, url.searchParams.get('unreadOnly') === 'true', page, size)
    },
    { allowBlocked: true },
  ),

  route.post(
    '/notifications/:id/read',
    ({ user, params }) => {
      const n = getDb().notifications.find((x) => x.id === params.id && x.userId === user.id)
      if (!n) throw new Problem(404, 'Recurso não encontrado', 'Notificação não encontrada.', 'NOT_FOUND')
      n.read = true
      return new Raw(new HttpResponse(null, { status: 204 }))
    },
    { allowBlocked: true },
  ),

  route.post(
    '/notifications/read-all',
    ({ user }) => {
      for (const n of getDb().notifications) if (n.userId === user.id) n.read = true
      return new Raw(new HttpResponse(null, { status: 204 }))
    },
    { allowBlocked: true },
  ),

  // --- demonstração: relógio simulado para os gatilhos de 72h/48h/24h, início e fim de campanha --------
  route.get(
    '/mock/clock/next-steps',
    () =>
      getDb().campaigns.flatMap((c) => {
        const step = nextStepOf(c.id)
        return step
          ? [
              {
                campaignId: c.id,
                title: `${c.advertiserName.split(',')[0]} — ${c.title}`,
                label: step.label,
                at: step.at ? new Date(step.at).toISOString() : null,
              },
            ]
          : []
      }),
    { auth: false },
  ),

  /** Avança o relógio até ao próximo passo de uma campanha (confirmação, instalação, prestação, fim). */
  route.post(
    '/mock/clock/next',
    ({ body }) => {
      const step = nextStepOf(String(body?.campaignId ?? ''))
      if (!step) throw badRequest('Esta campanha não tem mais passos.')
      if (!step.at) throw conflict(step.label)
      const hours = Math.max(1, Math.ceil((step.at - nowMs()) / 3_600_000))
      if (hours > 24 * 120) throw badRequest('O próximo passo está a mais de 120 dias.')
      pushClockUndo()
      advanceHours(hours)
      return { now: new Date(Date.now() + getDb().clockOffsetMs).toISOString(), undo: clockUndoCount(), label: step.label }
    },
    { auth: false },
  ),

  route.get('/mock/clock', () => ({ now: new Date(Date.now() + getDb().clockOffsetMs).toISOString(), undo: clockUndoCount() }), { auth: false }),

  route.post(
    '/mock/clock/advance',
    ({ body }) => {
      const hours = Number(body?.hours)
      if (!Number.isFinite(hours) || hours <= 0 || hours > 24 * 60) throw badRequest('Horas inválidas.')
      // Uma cópia de antes do avanço, para poder voltar atrás.
      pushClockUndo()
      advanceHours(hours)
      return { now: new Date(Date.now() + getDb().clockOffsetMs).toISOString(), undo: clockUndoCount() }
    },
    { auth: false },
  ),

  /** Desfaz o último avanço do relógio, com tudo o que aconteceu depois dele. */
  route.post(
    '/mock/clock/back',
    () => {
      const previous = popClockUndo()
      if (!previous) throw conflict('Não há avanços do relógio para desfazer.')
      setDb(previous)
      return { now: new Date(Date.now() + previous.clockOffsetMs).toISOString(), undo: clockUndoCount() }
    },
    { auth: false },
  ),
]

/** Avança em passos de 1 h para que cada gatilho dispare na ordem certa. */
function advanceHours(hours: number) {
  const d = getDb()
  for (let h = 0; h < hours; h++) {
    d.clockOffsetMs += 3_600_000
    runScheduler()
  }
}

/**
 * O próximo momento em que algo muda numa campanha, para o botão do Demo: pedido de confirmação (72 h antes),
 * fecho das inscrições e lembrete (24 h antes), dia da instalação, cada prestação, e o fim.
 * Sem hora quando o passo seguinte depende de alguém (o instalador dar baixa).
 */
function nextStepOf(campaignId: string): { label: string; at: number | null } | null {
  const d = getDb()
  const c = d.campaigns.find((x) => x.id === campaignId)
  if (!c || ['DRAFT', 'CANCELLED', 'COMPLETED'].includes(c.status)) return null
  const now = nowMs() + 60_000
  const H = 3_600_000
  const slot = Date.parse(`${c.installation.date}T${c.installation.time || '09:00'}:00.000Z`)
  const install = Date.parse(`${c.installation.date}T00:00:00.000Z`)
  const steps: { label: string; at: number }[] = []
  if (c.status === 'OPEN' || c.status === 'FILLED') {
    const waiting = d.cvs.some((cv) => cv.campaignId === c.id && cv.status === 'RESERVED')
    if (waiting) steps.push({ label: `Pedido de confirmação (72 h antes da instalação)`, at: slot - CONFIRM_RULE.askHours * H })
    steps.push({ label: `Inscrições fecham e lembrete (24 h antes)`, at: slot - CONFIRM_RULE.closeHours * H })
    steps.push({ label: `Dia da instalação (${date(c.installation.date)})`, at: install + H })
  }
  if (c.status === 'INSTALLING') return { label: 'À espera de o instalador dar baixa em todos os carros.', at: null }
  if (['ACTIVE', 'REMOVING'].includes(c.status)) {
    installmentDates(c).forEach((due, i) => steps.push({ label: `Prestação ${i + 1} disponível (${date(due)})`, at: Date.parse(`${due}T00:00:00.000Z`) + H }))
    steps.push({ label: `Fim da campanha (${date(c.endsOn)})`, at: Date.parse(`${c.endsOn}T00:00:00.000Z`) + 25 * H })
  }
  const next = steps.filter((s) => s.at > now).sort((a, b) => a.at - b.at)[0]
  return next ?? (c.status === 'REMOVING' ? { label: 'À espera da remoção do vinil.', at: null } : null)
}

export function assertSameOrg(userOrgId: string, orgId: string) {
  if (userOrgId !== orgId) throw forbidden()
}
