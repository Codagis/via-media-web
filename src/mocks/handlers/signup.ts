import type {
  AccountDocumentKind,
  AccountInvite,
  AccountInviteInput,
  AgencyInstaller,
  CompanySignupInput,
  CompanySignupResult,
  DriverProfile,
  IndependentSignupResult,
  PlatformDocument,
  InstallerInvite,
  InstallerRegistration,
  SubmittedDocument,
  Vehicle,
  VatRegime,
  OrgType,
  Organization,
  Role,
  SignupInput,
  SignupType,
  User,
} from '@/shared/api/types'
import { DEFAULT_INSTALL_DEFAULTS, ROLE } from '@/shared/lib/format'
import { audit, getDb, newId, notify, nowIso, nowMs, platformUsers, setSession } from '../db'
import { accountInviteErrors, COMPANY_KIND, nifKey, type TakenAccounts } from '../domain/accounts'
import { isValidIban, isValidNif, makeNif, makePtIban } from '../domain/fiscal'
import { addVehicle, BODY_TYPES, catalogBrands, checkVehicle, STORED_KIND, verifyDocument } from './fleet'
import { checkProfile, toCurrentUser } from './identity'
import { badRequest, conflict, find, Problem, requireRoles, route } from './http'
import { agencyPlan, planHas } from '../domain/plans'
import { isEmail, isPostalCode } from '@/shared/lib/fields'
import { rolesFromPerms } from '@/shared/lib/teamAccess'
import { teamRolesOf } from '../domain/team'
import { cleanPerms } from './team'
import { signupTracksOf, trackSignup } from '../domain/insights'
import { companySignupErrors, companySignupRequest, independentSignupErrors, independentSignupRequest } from '@/shared/lib/signup'
import { carCategories, catalogEntry } from '@/shared/lib/vehicleList'
import { uploadNameFor } from '@/shared/lib/fileStore'
import { applyPlan, DEFAULT_PLAN_ID, plansOf } from '../domain/plans'

/** O instalador e o convite como a API os devolve à agência (o link do convite só vem na resposta ao registo). */
const installerRow = (o: Organization): AgencyInstaller => ({
  id: o.id,
  name: o.name,
  nif: o.nif,
  email: o.email || null,
  managerName: o.managerName || null,
  managerPhone: o.managerPhone || null,
  approval: o.approval,
  users: getDb()
    .users.filter((u) => u.orgId === o.id)
    .map((u) => u.name),
})

const installerInviteRow = (i: AccountInvite): InstallerInvite => ({
  id: i.id,
  companyName: i.companyName,
  nif: i.nif,
  name: i.name,
  email: i.email,
  phone: i.phone,
  expiresAt: i.expiresAt,
  createdByName: i.createdByName,
  createdAt: i.createdAt,
})

const installerRule = (detail: string, errors?: Record<string, string>) => new Problem(422, 'Regra de negócio', detail, 'domain_rule_violation', errors)

const ROLE_OF: Record<SignupType, Role> = {
  AGENCY: 'AGENCY_ADMIN',
  FLEET: 'FLEET_MANAGER',
  INDEPENDENT: 'INDEPENDENT_DRIVER',
  INSTALLER: 'INSTALLER',
}

/** Tipos em que a conta nasce com uma empresa: os dados são os da empresa, e a pessoa é o responsável. */
const COMPANY_TYPE: Partial<Record<SignupType, OrgType>> = { AGENCY: 'AGENCY', FLEET: 'FLEET', INSTALLER: 'INSTALLER_COMPANY' }

const digits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('')
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]
const letters = () => Array.from({ length: 2 }, () => 'ABCDEFGHJKLMNPRSTUVXZ'[Math.floor(Math.random() * 21)]).join('')

const COMPANY_NAME: Partial<Record<SignupType, string>> = { AGENCY: 'Publicidade Exemplo', FLEET: 'Frota Exemplo', INSTALLER: 'Instalações Exemplo' }

const INVITE_DAYS = 7

/** Empresa e responsável: o cadastro público cria a conta pendente, a ativação de um convite da administração já aprovada. */
function createAccount(
  type: SignupType,
  company: Pick<Organization, 'name' | 'nif' | 'email' | 'address' | 'postalCode' | 'approval' | 'ibanRequest' | 'vatRegime' | 'installerFor'> & {
    directBrand: boolean
  },
  profile: DriverProfile,
  planId?: string,
) {
  const d = getDb()
  const now = nowIso()
  const { directBrand, ...fields } = company
  const o: Organization = {
    id: newId(),
    type: COMPANY_TYPE[type] ?? 'INDEPENDENT',
    ...fields,
    iban: null,
    ibanProofName: null,
    managerName: profile.name,
    managerEmail: profile.email,
    managerPhone: profile.phone,
    paymentModel: type === 'FLEET' ? 'VIA_FLEET' : type === 'INDEPENDENT' ? 'DIRECT' : null,
    reputation: type === 'FLEET' || type === 'INDEPENDENT' ? 80 : null,
    createdAt: now,
    ...(type === 'AGENCY' ? { installDefaults: { ...DEFAULT_INSTALL_DEFAULTS }, directBrand, servicePackage: 'WITH_PAYMENTS' as const } : {}),
  }
  // A empresa de publicidade entra no plano que escolheu (sem escolha, no de base).
  if (type === 'AGENCY') {
    const plans = plansOf(d).filter((p) => !p.archived)
    applyPlan(o, plans.find((p) => p.id === planId) ?? plans.find((p) => p.id === DEFAULT_PLAN_ID) ?? plans[0])
  }
  d.orgs.push(o)
  const user: User = { id: newId(), orgId: o.id, ...profile, roles: [ROLE_OF[type]], status: 'ACTIVE', createdAt: now, signedUp: true }
  d.users.push(user)
  return { org: o, user }
}

function takenAccounts(): TakenAccounts {
  const d = getDb()
  const open = d.accountInvites.filter((i) => inviteStatus(i) === 'PENDING')
  return {
    emails: new Set([...d.users.map((u) => u.email), ...open.map((i) => i.email)].map((e) => e.toLowerCase())),
    nifs: new Set([
      ...d.orgs.map((o) => nifKey(o.type, o.nif)),
      ...open.filter((i) => i.kind !== 'TEAM').map((i) => nifKey(COMPANY_KIND[i.kind as keyof typeof COMPANY_KIND].orgType, i.nif)),
    ]),
  }
}

function inviteStatus(i: AccountInvite) {
  if (i.status === 'PENDING' && Date.parse(i.expiresAt) < nowMs()) i.status = 'EXPIRED'
  return i.status
}

/** O instalador é cadastrado pela empresa de publicidade; as outras contas, pela Via Media. */
const invitedBy = (i: AccountInvite) => (i.agencyOrgId ? (getDb().orgs.find((o) => o.id === i.agencyOrgId)?.name ?? null) : null)

function openInvite(token: string) {
  const i = getDb().accountInvites.find((x) => x.link.endsWith(`/ativar/${token}`))
  if (!i) throw new Problem(404, 'Convite não encontrado', 'Este link de ativação não existe.', 'not_found')
  const status = inviteStatus(i)
  const by = invitedBy(i)
  if (status === 'EXPIRED')
    throw conflict(by ? `Este link expirou. Peça um novo a ${by}.` : 'Este link expirou. Peça um novo à Via Media.', 'invitation_expired')
  if (status === 'CANCELLED') throw conflict('Este convite foi cancelado pela Via Media.', 'invitation_cancelled')
  if (status === 'ACCEPTED') throw conflict('Esta conta já foi ativada. Entre com ela.', 'invitation_used')
  return i
}

/**
 * Cadastro público de agência, marca direta ou frota (T-00.02), como na API: confere tudo e devolve os erros de
 * campo de uma vez (400 no formato, 422 nas regras), cria a conta `PENDING` com o responsável, dá o funil como
 * concluído e avisa a Via Media. Sem sessão: o responsável ativa a conta pelo e-mail.
 */
function companySignup(raw: Record<string, unknown>): CompanySignupResult {
  const d = getDb()
  const input = companySignupRequest({
    type: raw.type as CompanySignupInput['type'],
    directBrand: raw.directBrand === true,
    companyName: String(raw.companyName ?? ''),
    nif: String(raw.nif ?? ''),
    companyEmail: String(raw.companyEmail ?? ''),
    address: String(raw.address ?? ''),
    postalCode: String(raw.postalCode ?? ''),
    district: String(raw.district ?? ''),
    municipality: String(raw.municipality ?? ''),
    name: String(raw.name ?? ''),
    email: String(raw.email ?? ''),
    phone: String(raw.phone ?? ''),
    planId: raw.planId ? String(raw.planId) : undefined,
    acceptedTerms: raw.acceptedTerms === true,
    trackId: raw.trackId ? String(raw.trackId) : undefined,
  })
  const format = companySignupErrors(input)
  // Como na API: o formato (400) é conferido antes das regras de negócio (422: dígito de controlo, plano, marca direta).
  const isRule = (k: string, v: string) => k === 'planId' || k === 'directBrand' || (k === 'nif' && v.startsWith('NIF inválido'))
  const shape = Object.fromEntries(Object.entries(format).filter(([k, v]) => !isRule(k, v)))
  if (Object.keys(shape).length) throw badRequest('Verifique os dados assinalados.', shape)
  const errors: Record<string, string> = { ...format }
  const orgType = COMPANY_TYPE[input.type]!
  if (!errors.nif && d.orgs.some((o) => o.type === orgType && o.nif === input.nif)) errors.nif = 'Já existe uma conta deste tipo com este NIF.'
  if (d.orgs.some((o) => o.email.toLowerCase() === input.companyEmail.toLowerCase())) errors.companyEmail = 'Já existe uma conta com este e-mail.'
  if (d.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase()))
    errors.email = 'Já existe uma pessoa com este e-mail. Entre com ela ou recupere a senha.'
  if (input.type === 'AGENCY' && input.planId && !plansOf(d).some((p) => p.id === input.planId && !p.archived))
    errors.planId = 'Escolha um dos planos disponíveis.'
  if (Object.keys(errors).length) throw new Problem(422, 'Regra de negócio não cumprida', 'Verifique os dados assinalados.', 'domain_rule_violation', errors)

  const profile: DriverProfile = { name: input.name, email: input.email.toLowerCase(), phone: input.phone, nif: '' }
  const { org: o, user } = createAccount(
    input.type,
    {
      name: input.companyName,
      nif: input.nif,
      email: input.companyEmail,
      address: input.address,
      postalCode: input.postalCode,
      approval: 'PENDING',
      ibanRequest: null,
      vatRegime: undefined,
      directBrand: input.directBrand,
    },
    profile,
    input.planId,
  )
  o.district = input.district
  o.municipality = input.municipality
  if (input.trackId) trackSignup({ id: input.trackId, type: input.type, step: 'DONE', orgId: o.id })
  notify(
    platformUsers('PLATFORM_ADMIN'),
    'Conta para validar',
    `${o.name} criou uma conta: ${o.directBrand ? 'marca com campanhas próprias' : ROLE[ROLE_OF[input.type]]}.`,
    '/admin/accounts',
  )
  audit(user.name, 'signup', `user/${user.id}`, null, { type: input.type, orgId: o.id })
  return { organizationId: o.id, approval: 'PENDING', activationEmail: user.email }
}

/**
 * Cadastro do motorista independente (T-00.03), como na API: 400 no formato, 422 nas regras (todos os campos de uma
 * vez), a conta `INDEPENDENT` `PENDING` com o motorista, o IBAN pendente sem comprovativo, o veículo `PENDING_DOCS`
 * com as categorias da lista e, com um carro fora da lista, o pedido de inclusão. Sem sessão nem ficheiros.
 */
function independentSignup(raw: Record<string, unknown>): IndependentSignupResult {
  const d = getDb()
  const v = (raw.vehicle ?? {}) as Record<string, unknown>
  const list = catalogBrands()
  const input = independentSignupRequest(
    {
      name: String(raw.name ?? ''),
      email: String(raw.email ?? ''),
      phone: String(raw.phone ?? ''),
      nif: String(raw.nif ?? ''),
      vatRegime: raw.vatRegime as VatRegime,
      iban: String(raw.iban ?? ''),
      vehicle: {
        plate: String(v.plate ?? ''),
        brand: String(v.brand ?? ''),
        model: String(v.model ?? ''),
        manufactureYear: Number(v.manufactureYear ?? 0),
        bodyType: String(v.bodyType ?? ''),
        district: String(v.district ?? ''),
        municipality: String(v.municipality ?? ''),
        habitualZone: v.habitualZone ? String(v.habitualZone) : undefined,
        modelRequestNote: v.modelRequestNote ? String(v.modelRequestNote) : undefined,
      },
      acceptedTerms: raw.acceptedTerms === true,
      trackId: raw.trackId ? String(raw.trackId) : undefined,
    },
    false,
  )
  const errors = independentSignupErrors(input)
  const isRule = (k: string, m: string) =>
    ['vehicle.manufactureYear'].includes(k) || (k === 'nif' && !m.startsWith('Indique o NIF') && !m.startsWith('O NIF tem')) || /inválid/.test(m)
  const shape = Object.fromEntries(Object.entries(errors).filter(([k, m]) => !isRule(k, m)))
  if (Object.keys(shape).length) throw badRequest('Verifique os dados assinalados.', shape)
  const plate = input.vehicle.plate.replace(/[\s-]/g, '').replace(/^(..)(..)(..)$/, '$1-$2-$3')
  if (!errors.email && d.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase()))
    errors.email = 'Já existe uma pessoa com este e-mail. Entre com ela ou recupere a senha.'
  if (!errors.nif && d.orgs.some((o) => o.type === 'INDEPENDENT' && o.nif === input.nif))
    errors.nif = 'Já existe um motorista independente com este NIF. Entre com a sua conta.'
  if (!errors['vehicle.plate'] && d.vehicles.some((x) => x.plate === plate)) errors['vehicle.plate'] = 'Esta matrícula já está registada na Via Media.'
  if (!BODY_TYPES.some((b) => b.code === input.vehicle.bodyType)) errors['vehicle.bodyType'] = 'Escolha o tipo de carroçaria.'
  if (Object.keys(errors).length) throw new Problem(422, 'Regra de negócio não cumprida', 'Verifique os dados assinalados.', 'domain_rule_violation', errors)

  const profile: DriverProfile = { name: input.name, email: input.email.toLowerCase(), phone: input.phone, nif: input.nif }
  const { org: o, user } = createAccount(
    'INDEPENDENT',
    {
      name: input.name,
      nif: input.nif,
      email: input.email,
      address: '',
      approval: 'PENDING',
      // O IBAN fica pendente e à espera do comprovativo, que se envia depois de entrar.
      ibanRequest: { iban: input.iban.replace(/\s+/g, '').toUpperCase(), proofName: '', requestedAt: nowIso(), status: 'PENDING' },
      vatRegime: input.vatRegime,
      directBrand: false,
    },
    profile,
  )
  const entry = catalogEntry(list, input.vehicle.brand, input.vehicle.model)
  const brand = list.find((b) => b.brand.toLowerCase() === input.vehicle.brand.toLowerCase())?.brand ?? input.vehicle.brand
  const vehicle: Vehicle = {
    id: newId(),
    ownerOrgId: o.id,
    plate,
    brand,
    model: entry?.model ?? input.vehicle.model,
    year: input.vehicle.manufactureYear,
    bodyType: BODY_TYPES.find((b) => b.code === input.vehicle.bodyType)!.label,
    categories: carCategories(entry, input.vehicle.manufactureYear),
    district: input.vehicle.district,
    municipality: input.vehicle.municipality,
    status: 'PENDING_DOCS',
    driverId: user.id,
    driverName: user.name,
    createdAt: nowIso(),
    version: 0,
  }
  d.vehicles.push(vehicle)
  let modelRequestId: string | null = null
  if (!entry) {
    modelRequestId = newId()
    d.vehicleRequests.push({
      id: modelRequestId,
      orgId: o.id,
      orgName: o.name,
      requestedBy: user.name,
      brand,
      model: input.vehicle.model,
      year: null,
      note: input.vehicle.modelRequestNote ?? '',
      status: 'PENDING',
      categories: [],
      createdAt: nowIso(),
    })
    notify(platformUsers('PLATFORM_ADMIN'), 'Carro fora da lista', `${o.name} pediu a inclusão de um ${brand} ${input.vehicle.model}.`, '/admin/vehicles')
  }
  if (input.trackId) trackSignup({ id: input.trackId, type: 'INDEPENDENT', step: 'DONE', orgId: o.id })
  notify(platformUsers('PLATFORM_ADMIN'), 'Conta para validar', `${o.name} criou uma conta: ${ROLE.INDEPENDENT_DRIVER}.`, '/admin/accounts')
  audit(user.name, 'signup', `user/${user.id}`, null, { type: 'INDEPENDENT', orgId: o.id })
  return { organizationId: o.id, approval: 'PENDING', activationEmail: user.email, vehicleId: vehicle.id, modelRequestId }
}

/** A mesma regra da API: pelo menos 10 caracteres, com letras e números. */
function passwordProblem(v: unknown) {
  const p = typeof v === 'string' ? v : ''
  return p.length < 10 || !/[A-Za-z]/.test(p) || !/\d/.test(p) ? 'Pelo menos 10 caracteres, com letras e números.' : ''
}

export const signupHandlers = [
  /** Só na demonstração: dados fictícios válidos, para simular um cadastro sem inventar NIF e IBAN. */
  route.get(
    '/mock/signup-example',
    ({ url }) => {
      const type = url.searchParams.get('type') as SignupType
      // Um nome que ainda ninguém usa na demonstração: dois iguais no login confundem.
      const used = new Set(getDb().users.map((u) => u.name))
      const names = [
        'Tomás Rocha',
        'Beatriz Lima',
        'Miguel Teixeira',
        'Rita Fonseca',
        'Duarte Pinto',
        'Leonor Matias',
        'Gonçalo Brito',
        'Mariana Lopes',
        'Afonso Ramos',
        'Carolina Neves',
      ].filter((n) => !used.has(n))
      const name = names.length ? pick(names) : `Pessoa Exemplo ${digits(3)}`
      const slug = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '.')
      const isCompany = !!COMPANY_TYPE[type]
      const hasIban = type !== 'INSTALLER'
      const example: Omit<SignupInput, 'type' | 'directBrand' | 'password'> = {
        companyName: isCompany ? `${COMPANY_NAME[type]} ${digits(3)}, Lda.` : '',
        companyEmail: isCompany ? `geral.${digits(3)}@exemplo.pt` : '',
        address: isCompany ? `Rua do Exemplo ${digits(2)}` : '',
        postalCode: isCompany ? `1000-${digits(3)}` : '',
        vatRegime: 'EXEMPT',
        name,
        email: `${slug}.${digits(3)}@exemplo.pt`,
        phone: `+351 9${digits(8)}`,
        nif: makeNif((isCompany ? '5' : '2') + digits(7)),
        iban: hasIban ? makePtIban(`0035${digits(17)}`) : '',
        ibanProofName: hasIban ? 'comprovativo_bancario_exemplo.pdf' : '',
        vehicle: {
          plate: `${letters()}-${digits(2)}-${letters()}`,
          brand: 'Toyota',
          model: 'Corolla',
          year: 2021,
          bodyType: 'Sedan',
          district: 'Lisboa',
          municipality: 'Sintra',
          certificateFrontName: 'certificado_matricula_frente.jpg',
          certificateBackName: 'certificado_matricula_verso.jpg',
        },
      }
      return example
    },
    { auth: false },
  ),

  route.post(
    '/signup',
    ({ body }) => {
      const d = getDb()
      const type = body.type as SignupType
      if (type === 'AGENCY' || type === 'FLEET') return companySignup(body)
      const role = ROLE_OF[type]
      if (!role) throw badRequest('Escolha o tipo de conta.')
      // O instalador entra sempre pela empresa de publicidade ou pela marca que trabalha com ele.
      if (type === 'INSTALLER') throw badRequest('O instalador é cadastrado pela empresa de publicidade ou pela marca com quem trabalha.')
      const orgType = COMPANY_TYPE[type]
      const companyName = String(body.companyName ?? '').trim()
      const companyEmail = String(body.companyEmail ?? '').trim()
      const address = String(body.address ?? '').trim()
      const postalCode = String(body.postalCode ?? '').trim()
      const nif = String(body.nif ?? '').replace(/\D/g, '')
      const iban = String(body.iban ?? '')
        .replace(/\s+/g, '')
        .toUpperCase()
      const ibanProofName = String(body.ibanProofName ?? '').trim()

      // Numa empresa o NIF é o dela; só o motorista tem NIF próprio.
      const { profile, errors } = checkProfile(orgType ? { ...body, nif: '' } : body, null, type === 'INDEPENDENT')
      if (orgType) {
        if (companyName.length < 2) errors.companyName = 'Indique o nome da empresa.'
        if (!isEmail(companyEmail)) errors.companyEmail = 'E-mail inválido.'
        if (address.length < 5) errors.address = 'Indique a morada.'
        if (!isPostalCode(postalCode)) errors.postalCode = 'Use o formato 1234-567.'
        if (!isValidNif(nif)) errors.nif = 'NIF inválido.'
        else if (d.orgs.some((o) => o.type === orgType && o.nif === nif)) errors.nif = 'Já existe uma empresa com este NIF.'
      }
      if (!isValidIban(iban)) errors.iban = 'IBAN inválido: confira as letras e os algarismos.'
      if (!ibanProofName) errors.ibanProofName = 'Anexe o comprovativo bancário.'
      if (type === 'INDEPENDENT') {
        if (!['EXEMPT', 'NORMAL'].includes(body.vatRegime)) errors.vatRegime = 'Indique se está isento de IVA ou no regime normal.'
        Object.assign(errors, checkVehicle(body.vehicle ?? {}))
      }
      if (passwordProblem(body.password)) errors.password = passwordProblem(body.password)
      if (Object.keys(errors).length) throw badRequest('Verifique os dados do cadastro.', errors)

      const { org: o, user } = createAccount(
        type,
        {
          name: orgType ? companyName : profile.name,
          nif: orgType ? nif : profile.nif,
          email: orgType ? companyEmail : profile.email,
          address,
          postalCode: orgType ? postalCode : undefined,
          approval: 'PENDING',
          // O IBAN fica a aguardar a validação da administração, tal como a conta.
          ibanRequest: iban ? { iban, proofName: ibanProofName, requestedAt: nowIso(), status: 'PENDING' } : null,
          vatRegime: type === 'INDEPENDENT' ? body.vatRegime : undefined,
          directBrand: !!body.directBrand,
        },
        profile,
        body.planId,
      )
      user.demoPassword = String(body.password)
      if (type === 'INDEPENDENT') addVehicle(o.id, user, body.vehicle)
      if (body.trackId && type === 'INDEPENDENT') trackSignup({ id: String(body.trackId), type, step: 'DONE', orgId: o.id })
      notify(
        platformUsers('PLATFORM_ADMIN'),
        'Conta para validar',
        `${o.name} criou uma conta: ${o.directBrand ? 'marca com campanhas próprias' : ROLE[role]}.`,
        '/admin/accounts',
      )
      audit(user.name, 'signup', `user/${user.id}`, null, { type, orgId: o.id })
      setSession(user.id)
      return toCurrentUser(user)
    },
    { auth: false },
  ),

  // --- contas criadas pela administração: a pessoa ativa-as pelo link que segue por e-mail ------------
  /** A página de cadastro regista até onde cada registo chegou (para o funil do painel). */
  route.post(
    '/signup/track',
    ({ body }) => {
      const type = body?.type
      if (!['FLEET', 'INDEPENDENT', 'AGENCY'].includes(type)) throw badRequest('Tipo inválido.')
      // Como na API: a conclusão é feita pelo próprio cadastro, e um registo concluído não volta a erro.
      if (body?.step === 'DONE')
        throw new Problem(422, 'Regra de negócio não cumprida', 'A conclusão do registo é feita pelo próprio cadastro.', 'domain_rule_violation')
      const step = body?.step === 'ERROR' ? 'ERROR' : 'STARTED'
      const id = body?.id ? String(body.id) : undefined
      const known = id ? signupTracksOf(getDb()).find((x) => x.id === id) : undefined
      if (id && !known) throw new Problem(404, 'Não encontrado', 'Registo do cadastro não encontrado.', 'not_found')
      if (known?.lastStep === 'DONE' && step === 'ERROR')
        throw new Problem(422, 'Regra de negócio não cumprida', 'Mudança de estado inválida: de Concluído para Com erro.', 'domain_rule_violation')
      const t = trackSignup({ id, type, step, errorGroup: body?.errorGroup ? String(body.errorGroup).slice(0, 80) : undefined })
      return { id: t.id }
    },
    { auth: false },
  ),

  route.get('/admin/account-invites', ({ user }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const d = getDb()
    for (const i of d.accountInvites) inviteStatus(i)
    return [...d.accountInvites].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }),

  route.post('/admin/account-invites', ({ user, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    if (body.kind === 'INSTALLER') throw badRequest('O instalador é cadastrado pela empresa de publicidade ou pela marca com quem trabalha.')
    const team = body.kind === 'TEAM'
    const input: AccountInviteInput = {
      kind: body.kind,
      roles: team && Array.isArray(body.roles) ? body.roles : [],
      companyName: team ? '' : String(body.companyName ?? '').trim(),
      nif: team ? '' : String(body.nif ?? '').replace(/\D/g, ''),
      name: String(body.name ?? '').trim(),
      email: String(body.email ?? '').trim(),
      phone: String(body.phone ?? '').trim(),
    }
    // Equipa: os acessos vêm do cargo (ou das permissões ajustadas só para a pessoa).
    if (team && body.teamRoleId) {
      const role = find(teamRolesOf(), String(body.teamRoleId), 'Cargo')
      input.teamRoleId = role.id
      input.perms = body.perms ? cleanPerms(body.perms) : null
      input.roles = rolesFromPerms(input.perms ?? role.perms)
    }
    const errors = accountInviteErrors(input, takenAccounts())
    if (Object.keys(errors).length) throw badRequest('Verifique os dados da conta.', errors)
    const token = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('')
    const invite: AccountInvite = {
      id: newId(),
      ...input,
      link: `${location.origin}/ativar/${token}`,
      expiresAt: new Date(nowMs() + INVITE_DAYS * 86_400_000).toISOString(),
      status: 'PENDING',
      createdById: user.id,
      createdByName: user.name,
      createdAt: nowIso(),
    }
    getDb().accountInvites.push(invite)
    audit(user.name, 'account_invite.create', `account_invite/${invite.id}`, null, {
      kind: input.kind,
      email: input.email,
      roles: input.roles,
      nif: input.nif || undefined,
    })
    return invite
  }),

  route.post('/admin/account-invites/:id/cancel', ({ user, params }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const i = find(getDb().accountInvites, params.id, 'Convite')
    if (inviteStatus(i) !== 'PENDING') throw conflict('Este convite já não está por ativar.')
    i.status = 'CANCELLED'
    audit(user.name, 'account_invite.cancel', `account_invite/${i.id}`, { status: 'PENDING' }, { status: 'CANCELLED' })
    return i
  }),

  route.get(
    '/account-invites/:token',
    ({ params }) => {
      const i = openInvite(params.token)
      return { kind: i.kind, roles: i.roles, companyName: i.companyName, name: i.name, email: i.email, phone: i.phone, invitedBy: invitedBy(i) }
    },
    { auth: false },
  ),

  route.post(
    '/account-invites/:token/accept',
    ({ params, body }) => {
      const d = getDb()
      const i = openInvite(params.token)
      const { profile, errors } = checkProfile({ name: body.name, phone: body.phone, email: i.email, nif: '' }, null, false)
      if (errors.email) throw conflict('Já existe uma conta com este e-mail. Entre com ela.', 'conflict')
      const companyEmail = String(body.companyEmail ?? '').trim()
      const address = String(body.address ?? '').trim()
      const postalCode = String(body.postalCode ?? '').trim()
      const district = String(body.district ?? '').trim()
      const municipality = String(body.municipality ?? '').trim()
      if (i.kind !== 'TEAM') {
        if (!isEmail(companyEmail)) errors.companyEmail = 'E-mail inválido.'
        if (address.length < 5) errors.address = 'Indique a morada.'
        if (!isPostalCode(postalCode)) errors.postalCode = 'Use o formato 1234-567.'
        if (!district) errors.district = 'Indique o distrito.'
        if (!municipality) errors.municipality = 'Indique o concelho.'
      }
      if (Object.keys(errors).length) throw badRequest('Verifique os dados.', errors)

      let user: User
      if (i.kind === 'TEAM') {
        const platform = d.orgs.find((o) => o.type === 'PLATFORM')!
        user = {
          id: newId(),
          orgId: platform.id,
          ...profile,
          roles: i.roles,
          teamRoleId: i.teamRoleId,
          perms: i.perms ?? null,
          status: 'ACTIVE',
          createdAt: nowIso(),
          signedUp: true,
        }
        d.users.push(user)
      } else {
        const kind = COMPANY_KIND[i.kind]
        if (d.orgs.some((o) => o.type === kind.orgType && o.nif === i.nif))
          throw conflict('Já existe uma empresa com este NIF. Fale com a Via Media.', 'conflict')
        // Foi a Via Media (ou, no instalador, a empresa de publicidade) que criou a empresa: a conta nasce aprovada.
        // O IBAN continua a passar pela validação.
        const account = createAccount(
          kind.signup,
          {
            name: i.companyName,
            nif: i.nif,
            email: companyEmail,
            address,
            postalCode,
            approval: 'APPROVED',
            ibanRequest: null,
            directBrand: kind.directBrand,
            installerFor: i.agencyOrgId ? [i.agencyOrgId] : undefined,
          },
          profile,
        )
        Object.assign(account.org, { district, municipality })
        user = account.user
        const area = kind.orgType === 'FLEET' ? '/fleet/company' : kind.orgType === 'AGENCY' ? '/agency/company' : null
        if (area)
          notify(
            [user.id],
            'Complete os dados da empresa',
            'Envie o IBAN com o comprovativo bancário e os documentos da empresa para a Via Media validar.',
            area,
          )
      }
      i.status = 'ACCEPTED'
      notify(
        [i.createdById],
        'Conta ativada',
        i.kind === 'TEAM' ? `${user.name} ativou a conta da equipa.` : `${i.companyName}: ${user.name} ativou a conta.`,
        i.kind === 'INSTALLER' ? '/agency/installers' : '/admin/users',
      )
      audit(user.name, 'account_invite.accept', `account_invite/${i.id}`, { status: 'PENDING' }, { status: 'ACCEPTED', userId: user.id })
      // Sem sessão, como na API: a pessoa define a senha pelo e-mail e só depois entra.
      return { organizationId: user.orgId, approval: 'APPROVED', activationEmail: user.email }
    },
    { auth: false },
  ),

  // --- instaladores da empresa de publicidade: o primeiro cadastro é sempre feito por ela, pelo NIF -----------
  route.get('/agency/installers', ({ user }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const d = getDb()
    const linked = d.orgs.filter((o) => o.type === 'INSTALLER_COMPANY' && o.installerFor?.includes(user.orgId))
    const invites = d.accountInvites.filter((i) => i.kind === 'INSTALLER' && i.agencyOrgId === user.orgId && inviteStatus(i) === 'PENDING')
    return { linked: linked.map(installerRow), invites: invites.map(installerInviteRow) }
  }),

  /** Se o instalador já tem conta na Via Media, basta o NIF: fica ligado também a esta empresa. */
  route.get('/agency/installers/lookup', ({ user, url }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const nif = String(url.searchParams.get('nif') ?? '').replace(/\D/g, '')
    if (!isValidNif(nif)) throw installerRule('Verifique os campos assinalados.', { nif: 'NIF inválido: confira os algarismos.' })
    const o = getDb().orgs.find((x) => x.type === 'INSTALLER_COMPANY' && x.nif === nif)
    if (!o) throw new Problem(404, 'Não encontrado', 'Não há nenhum instalador com este NIF. Envie-lhe um convite.', 'not_found')
    return { id: o.id, name: o.name, linked: !!o.installerFor?.includes(user.orgId) }
  }),

  route.post('/agency/installers', ({ user, body }): InstallerRegistration => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const d = getDb()
    const agency = getDb().orgs.find((o) => o.id === user.orgId)!
    if (!planHas(agencyPlan(d, agency.id), 'INSTALLERS')) throw installerRule('A gestão de instaladores não está incluída no seu plano.')
    const nif = String(body.nif ?? '').replace(/\D/g, '')
    const existing = d.orgs.find((o) => o.type === 'INSTALLER_COMPANY' && o.nif === nif)
    if (existing) {
      // Atribuição automática: o mesmo instalador trabalha para mais de uma empresa.
      if (existing.installerFor?.includes(user.orgId)) throw conflict('Este instalador já trabalha com a sua empresa.')
      existing.installerFor = [...(existing.installerFor ?? []), user.orgId]
      notify(
        d.users.filter((u) => u.orgId === existing.id).map((u) => u.id),
        'Nova empresa de publicidade',
        `${agency.name} passou a trabalhar consigo. As campanhas dela já aparecem na sua lista.`,
        '/installer',
      )
      audit(user.name, 'installer.link', `organization/${existing.id}`, null, { agency: agency.name })
      return { linked: installerRow(existing), invite: null, activationPath: null }
    }
    const input: AccountInviteInput = {
      kind: 'INSTALLER',
      roles: [],
      companyName: String(body.companyName ?? '').trim(),
      nif,
      name: String(body.name ?? '').trim(),
      email: String(body.email ?? '').trim(),
      phone: String(body.phone ?? '').trim(),
    }
    const errors = accountInviteErrors(input, takenAccounts())
    if (Object.keys(errors).length) throw installerRule('Verifique os campos assinalados.', errors)
    const token = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('')
    const invite: AccountInvite = {
      id: newId(),
      ...input,
      agencyOrgId: user.orgId,
      link: `${location.origin}/ativar/${token}`,
      expiresAt: new Date(nowMs() + INVITE_DAYS * 86_400_000).toISOString(),
      status: 'PENDING',
      createdById: user.id,
      createdByName: user.name,
      createdAt: nowIso(),
    }
    d.accountInvites.push(invite)
    audit(user.name, 'installer.invite', `account_invite/${invite.id}`, null, { companyName: input.companyName, nif })
    return { linked: null, invite: installerInviteRow(invite), activationPath: `/ativar/${token}` }
  }),

  /** Remove só a ligação a esta empresa: a conta do instalador e as outras ligações ficam. */
  route.delete('/agency/installers/:id', ({ user, params }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const o = getDb().orgs.find((x) => x.id === params.id && x.type === 'INSTALLER_COMPANY' && x.installerFor?.includes(user.orgId))
    if (!o) throw new Problem(404, 'Não encontrado', 'Instalador não encontrado.', 'not_found')
    o.installerFor = o.installerFor!.filter((id) => id !== user.orgId)
    audit(user.name, 'installer.unlink', `organization/${o.id}`, null, { agencyOrgId: user.orgId })
    return null
  }),

  route.post('/signup/independent', ({ body }) => independentSignup(body), { auth: false }),

  /** Independente, depois de entrar: o comprovativo bancário do IBAN que ficou pendente no cadastro. */
  route.post('/organizations/current/iban-proof', ({ user, body }) => {
    requireRoles(user, 'INDEPENDENT_DRIVER')
    const fileId = String(body.fileId ?? '')
    if (!fileId) throw badRequest('Verifique os dados assinalados.', { fileId: 'Envie o comprovativo bancário.' })
    const o = getDb().orgs.find((x) => x.id === user.orgId)!
    if (!o.ibanRequest || o.ibanRequest.status !== 'PENDING' || o.ibanRequest.proofName) throw conflict('Não há nenhum IBAN à espera do comprovativo.')
    o.ibanRequest.proofName = uploadNameFor(fileId) ?? 'comprovativo_bancario.pdf'
    audit(user.name, 'iban.proof', `organization/${o.id}`, null, { fileId })
    return null
  }),

  /** Documentos da conta: os da empresa, o Cartão de Cidadão do independente e o certificado de matrícula. */
  route.post('/documents', ({ user, body }): SubmittedDocument => {
    requireRoles(user, 'INDEPENDENT_DRIVER', 'FLEET_MANAGER', 'AGENCY_ADMIN', 'ADVERTISER_USER')
    const b = body as { kind?: AccountDocumentKind; vehicleId?: string; frontFileId?: string; backFileId?: string }
    const errors: Record<string, string> = {}
    if (!b.kind) errors.kind = 'Indique o tipo de documento.'
    if (!b.frontFileId) errors.frontFileId = 'Envie a frente do documento.'
    if (Object.keys(errors).length) throw badRequest('Verifique os dados assinalados.', errors)
    const refuse = (fields: Record<string, string>) =>
      new Problem(422, 'Regra de negócio não cumprida', 'Verifique os dados assinalados.', 'domain_rule_violation', fields)
    const d = getDb()
    const kind = b.kind!
    const independent = user.roles.includes('INDEPENDENT_DRIVER')
    if (kind === 'CITIZEN_CARD' && !independent) throw refuse({ kind: 'O Cartão de Cidadão é enviado pelo próprio motorista independente.' })
    const company = kind === 'COMPANY_CERTIFICATE' || kind === 'MANAGER_ID'
    if (company && independent) throw refuse({ kind: 'Este documento não é enviado por aqui.' })
    if (kind === 'VEHICLE_REGISTRATION' && !b.vehicleId) throw refuse({ vehicleId: 'Indique o veículo do certificado de matrícula.' })
    const vehicle = d.vehicles.find((x) => x.id === b.vehicleId && x.ownerOrgId === user.orgId)
    if (kind === 'VEHICLE_REGISTRATION' && !vehicle) throw new Problem(404, 'Não encontrado', 'Veículo não encontrado.', 'not_found')
    if (!company && !b.backFileId) throw refuse({ backFileId: 'Envie o verso do documento.' })
    if (b.frontFileId === b.backFileId) throw refuse({ backFileId: 'A frente e o verso têm de ser ficheiros diferentes.' })
    const owner: { type: PlatformDocument['ownerType']; id: string; label: string } = company
      ? { type: 'ORGANIZATION', id: user.orgId, label: d.orgs.find((x) => x.id === user.orgId)!.name }
      : kind === 'CITIZEN_CARD'
        ? { type: 'USER', id: user.id, label: user.name }
        : { type: 'VEHICLE', id: vehicle!.id, label: vehicle!.plate }
    if (d.documents.some((x) => x.ownerId === owner.id && x.kind === STORED_KIND[kind] && x.status !== 'APPROVED' && x.status !== 'REJECTED'))
      throw conflict('Já enviou este documento e está à espera de validação.')
    const id = newId()
    d.documents.push({
      id,
      ownerType: owner.type,
      ownerId: owner.id,
      ownerLabel: owner.label,
      orgId: user.orgId,
      kind: STORED_KIND[kind],
      fileName: uploadNameFor(b.frontFileId!) ?? 'frente.jpg',
      fileId: b.frontFileId!,
      ...(b.backFileId ? { backFileName: uploadNameFor(b.backFileId) ?? 'verso.jpg', backFileId: b.backFileId } : {}),
      status: 'UPLOADED',
      check: null,
      uploadedAt: nowIso(),
    })
    verifyDocument(id)
    audit(user.name, 'document.submit', `document/${id}`, null, { kind })
    return { id, kind, ownerType: owner.type, ownerId: owner.id, status: 'UPLOADED' }
  }),
]
