import type {
  AgencyOverview,
  BrandPayment,
  Campaign,
  CampaignInvite,
  CampaignStatus,
  CampaignSummary,
  CampaignDashboard,
  CampaignInput,
  CampaignReport,
  CampaignVehicle,
  Client,
  Offer,
  Organization,
  User,
  VehiclePosition,
} from '@/shared/api/types'
import {
  acceptsParticipants,
  AUDIENCE,
  audienceAllows,
  DAMAGE_POLICY,
  DEFAULT_INSTALL_DEFAULTS,
  monthlyAmount,
  paymentPlanText,
  zoneLabel,
} from '@/shared/lib/format'
import { getStoredFile } from '@/shared/lib/fileStore'
import { isEmail, isPostalCode, isValidNif, phoneProblem } from '@/shared/lib/fields'
import { audit, emit, getDb, newId, notify, notifyCampaignOwners, nowIso, nowMs, org, platformUsers, toCampaignVehicle, usersOfOrg, type CvRow } from '../db'
import { canonicalJson, sha256Hex } from '../domain/audit'
import { installmentAmount, installmentDates } from '../domain/payout'
import { campaignDays, quote } from '../domain/pricing'
import { agencyPlan, planHas } from '../domain/plans'
import { inCampaignZone, reserveVehicles, vehicleIneligibility } from '../domain/reservation'
import { OCCUPYING } from '../domain/stateMachine'
import { releaseSlot } from '../scheduler'
import { visibleVehicles } from './fleet'
import { badRequest, conflict, find, forbidden, hasRole, isPlatform, pageOf, Problem, requireApproved, requireRoles, route } from './http'

const isAgency = (u: User) => hasRole(u, 'AGENCY_ADMIN', 'AGENCY_USER')

const CAMPAIGN_STATUSES: CampaignStatus[] = ['DRAFT', 'PUBLISHED', 'OPEN', 'FILLED', 'INSTALLING', 'ACTIVE', 'REMOVING', 'COMPLETED', 'CANCELLED']

/** A lista de campanhas da agência como a API a devolve: filtros (estado, marca, período, pesquisa) e página. */
function agencyCampaignPage(mine: Campaign[], q: URLSearchParams) {
  const page = Number(q.get('page') ?? 0)
  const size = Number(q.get('size') ?? 20)
  const text = (q.get('q') ?? '').trim().toLowerCase()
  const from = q.get('from')
  const to = q.get('to')
  const statuses = q
    .getAll('status')
    .flatMap((v) => v.split(','))
    .filter(Boolean)
  const invalid = (field: string, message: string) => badRequest(message, { [field]: message })
  if (!Number.isInteger(page) || page < 0) throw invalid('page', 'A página não pode ser negativa.')
  if (!Number.isInteger(size) || size < 1) throw invalid('size', 'Peça pelo menos uma campanha por página.')
  if (size > 100) throw invalid('size', 'Peça no máximo 100 campanhas por página.')
  if (text.length > 100) throw invalid('q', 'Pesquise com no máximo 100 caracteres.')
  if (statuses.some((s) => !CAMPAIGN_STATUSES.includes(s as CampaignStatus))) throw invalid('status', 'Estado de campanha desconhecido.')
  if (from && to && to < from)
    throw new Problem(422, 'Pedido inválido', 'O fim do período não pode ser antes do início.', 'VALIDATION', {
      to: 'O fim do período não pode ser antes do início.',
    })
  const advertiser = q.get('advertiserOrgId')
  const rows = mine
    .filter((c) => !statuses.length || statuses.includes(c.status))
    .filter((c) => !advertiser || c.advertiserOrgId === advertiser)
    .filter((c) => (!from || c.endsOn >= from) && (!to || c.startsOn <= to))
    .filter((c) => !text || `${c.title} ${c.advertiserName}`.toLowerCase().includes(text))
    .map((c): CampaignSummary => ({
      id: c.id,
      advertiserOrgId: c.advertiserOrgId,
      advertiserName: c.advertiserName,
      title: c.title,
      logoUrl: c.logoUrl,
      brandColor: c.brandColor,
      startsOn: c.startsOn,
      endsOn: c.endsOn,
      status: c.status,
      vehiclesRequired: c.vehiclesRequired,
      vehiclesConfirmed: c.vehiclesConfirmed,
      monthlyAmount: monthlyAmount(c),
      createdAt: c.createdAt,
      publishedAt: c.publishedAt,
    }))
  return pageOf(rows, page, size)
}
const isSupplier = (u: User) => hasRole(u, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER')
const isBrand = (u: User) => hasRole(u, 'ADVERTISER_USER')
const ref = (cv: { id: string }) => 'VM-' + cv.id.slice(-5).toUpperCase()

/** Campanhas que uma frota/independente pode ver: abertas com veículos elegíveis por categoria e zona, ou em que já participa. */
function supplierCampaigns(user: User): Campaign[] {
  const d = getDb()
  const mine = d.vehicles.filter((v) => v.ownerOrgId === user.orgId)
  // O independente também vê as campanhas em que participa pela frota com que trabalha.
  const participating = new Set(d.cvs.filter((cv) => cv.orgId === user.orgId || cv.driverId === user.id).map((cv) => cv.campaignId))
  const offered = new Set(d.offers.filter((o) => o.orgId === user.orgId).map((o) => o.campaignId))
  const me = org(user.orgId)
  const approved = me.approval === 'APPROVED'
  return d.campaigns.filter(
    (c) =>
      participating.has(c.id) ||
      offered.has(c.id) ||
      (approved &&
        ['OPEN', 'FILLED'].includes(c.status) &&
        audienceAllows(c, me.type) &&
        mine.some((v) => v.categories.some((k) => c.categories.includes(k)) && inCampaignZone(v, c))),
  )
}

export function visibleCampaigns(user: User): Campaign[] {
  const d = getDb()
  if (isPlatform(user)) return d.campaigns
  if (isAgency(user)) return d.campaigns.filter((c) => c.agencyOrgId === user.orgId)
  // A marca só acompanha as campanhas depois de a Via Media validar a conta.
  if (isBrand(user)) return org(user.orgId).approval === 'APPROVED' ? d.campaigns.filter((c) => c.advertiserOrgId === user.orgId && c.status !== 'DRAFT') : []
  if (isSupplier(user)) return supplierCampaigns(user)
  if (hasRole(user, 'FLEET_DRIVER')) {
    const ids = new Set(d.cvs.filter((cv) => cv.driverId === user.id).map((cv) => cv.campaignId))
    return d.campaigns.filter((c) => ids.has(c.id))
  }
  // O instalador vê as campanhas das empresas de publicidade e marcas para quem trabalha.
  if (hasRole(user, 'INSTALLER')) {
    const agencies = new Set(org(user.orgId).installerFor ?? [])
    return d.campaigns.filter((c) => agencies.has(c.agencyOrgId) && ['FILLED', 'OPEN', 'INSTALLING', 'ACTIVE', 'REMOVING'].includes(c.status))
  }
  throw forbidden()
}

export function campaignFor(user: User, id: string): Campaign {
  const c = visibleCampaigns(user).find((x) => x.id === id)
  if (!c) throw forbidden('Campanha não encontrada ou sem acesso.')
  return c
}

/** A agência nunca vê nome ou contacto do motorista. */
function forAgency(cv: CampaignVehicle): CampaignVehicle {
  return { ...cv, driverId: null, driverName: null, orgName: '—' }
}

/**
 * A marca só acompanha a execução: o valor pago aos participantes, a margem da Via Media e o contrato
 * são da relação com a empresa de publicidade. Vê as matrículas, mas não as frotas nem os motoristas.
 */
const withoutValues = (c: Campaign): Campaign => ({ ...c, amountPerVehicle: 0, monthlyAmount: 0, quote: null, snapshot: null })
const forBrandCv = (cv: CampaignVehicle): CampaignVehicle => ({ ...forAgency(cv), offerId: '', vehicleId: '', orgId: '', damages: [] })
// O motorista de frota não recebe da campanha: o carro é da frota, e ele só precisa da data e da hora.
const forViewer = (user: User, c: Campaign) => (isBrand(user) || hasRole(user, 'FLEET_DRIVER') ? withoutValues(c) : c)

/** Os danos registados na instalação só seguem para a empresa de publicidade. */
function forViewerCv(user: User, cv: CampaignVehicle): CampaignVehicle {
  if (isBrand(user)) return forBrandCv(cv)
  if (isAgency(user)) return forAgency(cv)
  return isPlatform(user) || hasRole(user, 'INSTALLER') ? cv : { ...cv, damages: [] }
}

/** O pagamento que a marca faz à agência. Valor 0: a agência ainda não indicou o valor e a data. */
function brandPaymentRow(c: Campaign): BrandPayment | null {
  const r = getDb().receivables.find((x) => x.campaignId === c.id && x.leg === 'BRAND_TO_AGENCY')
  if (!r) return null
  const agency = org(c.agencyOrgId)
  return {
    id: r.id,
    campaignId: c.id,
    campaignTitle: c.title,
    amount: r.amount,
    dueOn: r.dueOn,
    status: r.status,
    paidAt: r.paidAt,
    proofName: r.proofName,
    issue: r.issue ?? null,
    agencyName: agency.name,
    agencyNif: agency.nif,
    agencyAddress: agency.address,
    agencyEmail: agency.email,
    iban: agency.iban,
  }
}

/** No painel da campanha: só quando a agência já indicou o valor e a data. */
const brandPaymentOf = (c: Campaign): BrandPayment | null => {
  const p = brandPaymentRow(c)
  return p?.amount ? p : null
}

const BRAND_EVENTS = new Set([
  'CampaignPublished',
  'CampaignFilled',
  'InstallationStarted',
  'VinylInstalled',
  'InstallationRejected',
  'NoShow',
  'VehicleSlotReleased',
  'CampaignStarted',
  'CampaignEnded',
  'VinylRemoved',
  'CampaignCompleted',
])

export function visibleCvs(user: User): CvRow[] {
  const d = getDb()
  if (isPlatform(user) || hasRole(user, 'INSTALLER')) return d.cvs
  if (isAgency(user)) {
    const ids = new Set(d.campaigns.filter((c) => c.agencyOrgId === user.orgId).map((c) => c.id))
    return d.cvs.filter((cv) => ids.has(cv.campaignId))
  }
  if (isBrand(user)) {
    const ids = new Set(visibleCampaigns(user).map((c) => c.id))
    return d.cvs.filter((cv) => ids.has(cv.campaignId))
  }
  if (isSupplier(user)) return d.cvs.filter((cv) => cv.orgId === user.orgId || (hasRole(user, 'INDEPENDENT_DRIVER') && cv.driverId === user.id))
  if (hasRole(user, 'FLEET_DRIVER')) return d.cvs.filter((cv) => cv.driverId === user.id)
  throw forbidden()
}

export function cvFor(user: User, id: string): CvRow {
  const cv = visibleCvs(user).find((x) => x.id === id)
  if (!cv) throw forbidden('Veículo em campanha não encontrado ou sem acesso.')
  return cv
}

/** As regras da API: o que falta ou está mal escrito dá 400; as regras de negócio dão 422, todas de uma vez. */
function validateCampaign(body: Partial<CampaignInput>, agency: Organization) {
  const missing: Record<string, string> = {}
  if (!body.title?.trim()) missing.title = 'Indique o título da campanha.'
  if (!body.categories?.length) missing.categories = 'Escolha pelo menos uma categoria.'
  if (!body.applicationTypes?.length) missing.applicationTypes = 'Escolha pelo menos um local de aplicação.'
  if (!body.zones?.length) missing.zones = 'Indique pelo menos uma zona.'
  else if (body.zones.some((z) => !Number.isInteger(z.vehicles) || z.vehicles < 1)) missing.zones = 'Indique quantos carros quer em cada zona.'
  if (!body.startsOn) missing.startsOn = 'Indique a data de início.'
  if (!body.endsOn) missing.endsOn = 'Indique a data de fim.'
  if (!(Number(body.monthlyAmount) > 0)) missing.monthlyAmount = 'Indique o valor por mês em cada carro.'
  if (!body.paymentPlan?.kind) missing.paymentPlan = 'Indique o plano de pagamento.'
  for (const k of ['installation', 'removal'] as const) {
    const at = body[k]
    if (!at && k === 'installation') missing.installation = 'Indique a data, a hora e o local da instalação.'
    if (at && !at.date) missing[`${k}.date`] = 'Indique a data.'
    if (at && !at.time) missing[`${k}.time`] = 'Indique a hora.'
    if (at && !at.location?.trim()) missing[`${k}.location`] = 'Indique a morada.'
  }
  if (Object.keys(missing).length) throw new Problem(400, 'Pedido inválido', 'Verifique os dados assinalados.', 'invalid_request', missing)

  const rules: Record<string, string> = {}
  const today = nowIso().slice(0, 10)
  const { startsOn, endsOn, installation, removal, zones, paymentPlan } = body as CampaignInput
  if (!agency.directBrand && !getDb().orgs.some((o) => o.id === body.advertiserOrgId && o.agencyOrgId === agency.id))
    rules.advertiserOrgId = 'Escolha a marca entre os seus clientes.'
  if (startsOn < today) rules.startsOn = 'A campanha não pode começar no passado.'
  if (endsOn <= startsOn) rules.endsOn = 'O fim tem de ser depois do início.'
  if (installation.date > startsOn) rules.installation = 'A instalação tem de ser até ao início da campanha.'
  else if (installation.date < today) rules.installation = 'A instalação não pode ser no passado.'
  if (removal && removal.date < endsOn) rules.removal = 'A remoção tem de ser no fim da campanha ou depois.'
  else if (body.removalByInstaller && !removal) rules.removal = 'A remoção pelo instalador precisa de data, hora e morada.'
  if (paymentPlan.kind === 'SINGLE' && !paymentPlan.date) rules.paymentPlan = 'Indique a data do pagamento.'
  if (paymentPlan.kind === 'MONTHLY' && !(Number.isInteger(paymentPlan.day) && paymentPlan.day >= 1 && paymentPlan.day <= 31))
    rules.paymentPlan = 'Escolha um dia entre 1 e 31.'
  // Sem a função de categorias no plano, as campanhas são só Standard.
  if (!planHas(agencyPlan(getDb(), agency.id), 'CATEGORIES') && body.categories!.some((k) => k !== 'STANDARD'))
    rules.categories = 'O seu plano só inclui a categoria Standard. Mude de plano para escolher outras.'
  if (body.applicationTypes!.includes('FULL_WRAP')) rules.applicationTypes = 'O revestimento integral só existe em campanhas antigas.'
  if (body.applicationTypes!.includes('INTERIOR') && !body.interiorItems?.length) rules.interiorItems = 'Indique o que vai no interior do veículo.'
  if (new Set(zones.map((z) => `${z.scope}|${z.district}|${z.municipality}`)).size !== zones.length)
    rules.zones = 'Há zonas repetidas: junte os carros na mesma zona.'
  else if (zones.some((z) => !!z.district !== (z.scope !== 'NATIONAL') || !!z.municipality !== (z.scope === 'MUNICIPALITY')))
    rules.zones = 'Cada zona precisa do distrito e do concelho certos para o âmbito escolhido.'
  if (Object.keys(rules).length) throw new Problem(422, 'Regra de negócio não cumprida', 'Verifique os dados assinalados.', 'domain_rule_violation', rules)
}

const campaignRule = (detail: string) => new Problem(422, 'Regra de negócio não cumprida', detail, 'domain_rule_violation')

/** O logótipo enviado fica neste navegador; a campanha guarda-o já como imagem, para aparecer em todos os perfis. */
async function logoOf(fileId: string | null | undefined, current?: Campaign) {
  if (!fileId) return null
  if (current?.logoFileId === fileId) return current.logoUrl
  const file = await getStoredFile(fileId)
  if (!file) throw new Problem(404, 'Não encontrado', 'Ficheiro não encontrado.', 'not_found')
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file.blob)
  })
}

/** A marca vem da lista de clientes (ou é a própria empresa, numa marca com contrato direto); o total de carros, dos locais. */
async function fromInput(body: CampaignInput, agency: Organization, current?: Campaign) {
  const advertiser = agency.directBrand ? agency : find(getDb().orgs, body.advertiserOrgId!, 'Marca')
  return {
    advertiserOrgId: agency.directBrand ? null : advertiser.id,
    advertiserName: advertiser.name,
    logoUrl: (await logoOf(body.logoFileId, current)) ?? (agency.directBrand ? (agency.whiteLabel?.logoUrl ?? null) : (advertiser.logoUrl ?? null)),
    districts: [...new Set(body.zones.flatMap((z) => z.district ?? []))],
    vehiclesRequired: body.zones.reduce((s, z) => s + z.vehicles, 0),
    targetZone: body.zones.map(zoneLabel).join(', '),
  }
}

/**
 * Condições da remoção, prazo de reclamação e política de danos vêm dos padrões da empresa. A remoção é escolhida em
 * cada campanha (a caixa começa como nos padrões), e quem paga os participantes vem do pacote de serviços.
 */
function companyDefaults(orgId: string, removal: Campaign['removal']) {
  const o = org(orgId)
  const defaults = { ...DEFAULT_INSTALL_DEFAULTS, ...o.installDefaults }
  return {
    removalByInstaller: !!removal,
    removalConditions: defaults.removalConditions,
    claimDays: defaults.claimDays,
    damagePolicy: defaults.damagePolicy,
    paymentBy: o.servicePackage === 'PLATFORM_ONLY' ? ('AGENCY' as const) : ('VIA_MEDIA' as const),
  }
}

/** A quilometragem só aparece com o rastreio no plano da empresa de publicidade (a Via Media vê sempre). */
const kmTracking = (user: User, c: Campaign) => isPlatform(user) || planHas(agencyPlan(getDb(), c.agencyOrgId), 'KM_TRACKING')

/** O preço por carro do plano da empresa de publicidade: dá a gestão da Via Media no orçamento. */
const planFee = (agencyOrgId: string) => agencyPlan(getDb(), agencyOrgId).pricePerVehicle

function quoteFor(
  c: Pick<Campaign, 'monthlyAmount' | 'categories' | 'districts' | 'startsOn' | 'endsOn' | 'applicationTypes' | 'vinylSize' | 'vehiclesRequired'>,
  agencyOrgId: string,
) {
  return quote(
    {
      planFeePerVehicle: planFee(agencyOrgId),
      monthlyAmount: c.monthlyAmount,
      categories: c.categories,
      districts: c.districts,
      startsOn: c.startsOn,
      endsOn: c.endsOn,
      applicationTypes: c.applicationTypes,
      vinylSize: c.vinylSize,
      vehiclesRequired: c.vehiclesRequired,
    },
    getDb().pricing,
  )
}

/** Marca cliente, com as regras da API: o formato dá 400; o NIF, o e-mail e a morada incompleta dão 422. */
function checkClient(body: Record<string, unknown>, agencyOrgId: string, current?: Organization) {
  const text = (k: string) => String(body[k] ?? '').trim()
  const format: Record<string, string> = {}
  if (!text('name')) format.name = 'Indique o nome da marca.'
  if (!text('nif')) format.nif = 'Indique o NIF.'
  if (!text('email')) format.email = 'Indique o e-mail.'
  else if (!isEmail(text('email'))) format.email = 'E-mail inválido.'
  if (text('postalCode') && !isPostalCode(text('postalCode'))) format.postalCode = 'Use o formato 1234-567.'
  if (text('managerPhone') && phoneProblem(text('managerPhone'))) format.managerPhone = 'Telefone inválido.'
  if (Object.keys(format).length) throw new Problem(400, 'Pedido inválido', 'Verifique os campos assinalados.', 'invalid_request', format)
  const rules: Record<string, string> = {}
  const d = getDb()
  const email = text('email').toLowerCase()
  if (current) {
    if (text('nif') !== current.nif) rules.nif = 'O NIF da marca não se altera. Registe outra marca se o NIF estiver errado.'
    if (email !== current.email.toLowerCase()) rules.email = 'O e-mail da marca não se altera: é o acesso do utilizador da marca.'
  } else {
    if (!isValidNif(text('nif'))) rules.nif = 'NIF inválido: confira os algarismos.'
    else if (d.orgs.some((o) => o.type === 'ADVERTISER' && o.agencyOrgId === agencyOrgId && o.nif === text('nif')))
      rules.nif = 'Esta marca já é cliente da sua empresa.'
    if (d.users.some((u) => u.email.toLowerCase() === email)) rules.email = 'Já existe uma conta com este e-mail.'
  }
  const address = ['address', 'postalCode', 'district', 'municipality'].map(text)
  if (address.some(Boolean) && !address.every(Boolean)) rules.address = 'Indique a morada completa: rua, código postal, distrito e concelho.'
  if (Object.keys(rules).length) throw new Problem(422, 'Regra de negócio', 'Verifique os campos assinalados.', 'domain_rule_violation', rules)
}

const clientFields = (body: Record<string, unknown>) => {
  const text = (k: string) => String(body[k] ?? '').trim()
  return {
    name: text('name'),
    nif: text('nif'),
    email: text('email').toLowerCase(),
    address: text('address'),
    postalCode: text('postalCode'),
    district: text('district'),
    municipality: text('municipality'),
    managerName: text('managerName') || text('name'),
    managerEmail: text('email').toLowerCase(),
    managerPhone: text('managerPhone'),
  }
}

/** A marca como a API a devolve (AgencyClientDto): sem IBAN nem logótipo. */
const clientRow = (o: Organization): Client => ({
  id: o.id,
  name: o.name,
  nif: o.nif,
  email: o.email,
  address: o.address || null,
  postalCode: o.postalCode || null,
  district: o.district || null,
  municipality: o.municipality || null,
  managerName: o.managerName || null,
  managerEmail: o.managerEmail || null,
  managerPhone: o.managerPhone || null,
  approval: o.approval,
  approvalNote: o.approval === 'REJECTED' ? (o.approvalNote ?? null) : null,
  campaigns: getDb().campaigns.filter((c) => c.advertiserOrgId === o.id).length,
  createdAt: o.createdAt,
})

export const campaignHandlers = [
  route.post('/pricing/quote', ({ user, body }) =>
    quote({ ...body, planFeePerVehicle: getDb().orgs.find((o) => o.id === user.orgId)?.type === 'AGENCY' ? planFee(user.orgId) : undefined }, getDb().pricing),
  ),

  // --- clientes da empresa de publicidade -------------------------------------------------------------
  route.get('/agency/clients', ({ user, url }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const page = Number(url.searchParams.get('page') ?? 0)
    const size = Number(url.searchParams.get('size') ?? 20)
    if (size > 100) throw badRequest('Peça no máximo 100 marcas por página.', { size: 'Peça no máximo 100 marcas por página.' })
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
    const approval = url.searchParams.get('approval')
    const rows = getDb()
      .orgs.filter((o) => o.type === 'ADVERTISER' && o.agencyOrgId === user.orgId)
      .filter((o) => !approval || o.approval === approval)
      .filter((o) => !q || [o.name, o.nif, o.email].some((v) => v.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(clientRow)
    return pageOf(rows, page, size)
  }),

  route.post('/agency/clients', ({ user, body }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    if (org(user.orgId).directBrand) throw new Problem(422, 'Regra de negócio', 'Uma marca com contrato direto não regista clientes.', 'domain_rule_violation')
    checkClient(body, user.orgId)
    const d = getDb()
    const now = nowIso()
    const o: Organization = {
      id: newId(),
      type: 'ADVERTISER',
      ...clientFields(body),
      iban: null,
      ibanProofName: null,
      ibanRequest: null,
      // A marca fica pendente até a Via Media validar; a empresa de publicidade continua a trabalhar com ela.
      approval: 'PENDING',
      paymentModel: null,
      reputation: null,
      createdAt: now,
      agencyOrgId: user.orgId,
    }
    d.orgs.push(o)
    const contact: User = {
      id: newId(),
      orgId: o.id,
      name: o.managerName || o.name,
      email: o.managerEmail,
      phone: o.managerPhone,
      roles: ['ADVERTISER_USER'],
      status: 'ACTIVE',
      createdAt: now,
      signedUp: true,
    }
    d.users.push(contact)
    notify(platformUsers('PLATFORM_ADMIN'), 'Conta para validar', `${org(user.orgId).name} cadastrou a marca ${o.name}.`, '/admin/accounts')
    audit(user.name, 'client.create', `organization/${o.id}`, null, { name: o.name })
    return clientRow(o)
  }),

  route.put('/agency/clients/:id', ({ user, params, body }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const d = getDb()
    const o = d.orgs.find((x) => x.id === params.id && x.type === 'ADVERTISER' && x.agencyOrgId === user.orgId)
    if (!o) throw new Problem(404, 'Não encontrado', 'Marca não encontrada.', 'not_found')
    checkClient(body, user.orgId, o)
    const contact = d.users.find((u) => u.orgId === o.id)
    Object.assign(o, clientFields(body))
    if (contact) Object.assign(contact, { name: o.managerName, phone: o.managerPhone })
    audit(user.name, 'client.update', `organization/${o.id}`, null, { name: o.name })
    return clientRow(o)
  }),

  /** Pagamentos › A pagar da marca: um pagamento por campanha, à agência. */
  route.get('/brand/payments', ({ user }) => {
    requireRoles(user, 'ADVERTISER_USER')
    return visibleCampaigns(user).flatMap((c) => brandPaymentRow(c) ?? [])
  }),

  /**
   * A marca marca que pagou (um ou vários), com o comprovativo da transferência: fica pago na hora, sem esperar
   * pela agência, que é avisada e vê o comprovativo em Recebidos. Se não recebeu, reporta o problema.
   */
  route.post('/brand/payments/batch-paid', ({ user, body, now }) => {
    requireRoles(user, 'ADVERTISER_USER')
    const d = getDb()
    const mine = new Set(visibleCampaigns(user).map((c) => c.id))
    const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String) : []
    const proofName = String(body.proofName ?? '').trim()
    if (!ids.length) throw badRequest('Selecione pelo menos um pagamento.')
    if (!proofName) throw badRequest('Anexe o comprovativo da transferência.', { proofName: 'Anexe o comprovativo da transferência.' })
    const list = [...new Set(ids)].map((id) => {
      const r = d.receivables.find((x) => x.id === id && x.leg === 'BRAND_TO_AGENCY' && mine.has(x.campaignId))
      if (!r) throw forbidden()
      if (!r.amount) throw conflict(`${r.campaignTitle}: a agência ainda não indicou o valor.`)
      if (r.status === 'PAID') throw conflict(`${r.campaignTitle}: este pagamento já foi marcado como pago.`)
      return r
    })
    for (const r of list) {
      r.status = 'PAID'
      r.paidAt = now
      r.proofName = proofName
      r.declaredPaidAt = null
      const c = find(d.campaigns, r.campaignId)
      notify(
        usersOfOrg(c.agencyOrgId),
        'Pagamento da marca',
        `${r.fromName} pagou ${r.amount.toFixed(2)} € (${r.campaignTitle}). O comprovativo está em Recebidos.`,
        `/agency/payments/receive/${c.id}?tab=received`,
      )
    }
    audit(user.name, 'brand_payment.batch_paid', `organization/${user.orgId}`, null, { ids: list.map((r) => r.id), proofName })
    return { count: list.length }
  }),

  route.get('/agency/overview', ({ user }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const d = getDb()
    const mine = d.campaigns.filter((c) => c.agencyOrgId === user.orgId)
    const ids = new Set(mine.map((c) => c.id))
    const rows = d.cvs.filter((cv) => ids.has(cv.campaignId))
    const confirmedOrWorse = rows.filter((cv) => cv.t24.sentAt || cv.status === 'NO_SHOW')
    const fillHours = mine.filter((c) => c.publishedAt && c.filledAt).map((c) => (Date.parse(c.filledAt!) - Date.parse(c.publishedAt!)) / 3_600_000)
    const overview: AgencyOverview = {
      noShowRate: confirmedOrWorse.length ? Math.round((rows.filter((cv) => cv.status === 'NO_SHOW').length / confirmedOrWorse.length) * 1000) / 10 : 0,
      avgFillHours: fillHours.length ? Math.round(fillHours.reduce((s, h) => s + h, 0) / fillHours.length) : null,
      activeVehicles: rows.filter((cv) => cv.status === 'ACTIVE').length,
      kmTotal: Math.round(rows.reduce((s, cv) => s + Object.values(cv.dailyKm).reduce((a, k) => a + k, 0), 0)),
    }
    return overview
  }),

  // A agência recebe a página da API (CampaignController.list, T-02.01). Os outros perfis ainda não têm esta lista na
  // API: ficam com a lista completa do protótipo até as telas deles serem ligadas.
  route.get('/campaigns', ({ user, url }) => {
    const all = [...visibleCampaigns(user)].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return isAgency(user) ? agencyCampaignPage(all, url.searchParams) : all.map((c) => forViewer(user, c))
  }),

  route.get('/campaigns/:id', ({ user, params }) => forViewer(user, campaignFor(user, params.id))),

  route.post('/campaigns', async ({ user, body }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const agency = org(user.orgId)
    validateCampaign(body, agency)
    const fields = await fromInput(body, agency)
    const q = quoteFor({ ...body, ...fields }, user.orgId)
    const c: Campaign = {
      ...(body as CampaignInput),
      conditions: body.conditions ?? '',
      ...fields,
      id: newId(),
      agencyOrgId: user.orgId,
      agencyName: agency.name,
      ...companyDefaults(user.orgId, body.removal ?? null),
      brandColor: '#0876F3',
      monthlyAmount: q.monthlyAmount,
      amountPerVehicle: q.amountPerVehicle,
      vehiclesConfirmed: 0,
      status: 'DRAFT',
      snapshot: null,
      quote: q,
      createdAt: nowIso(),
      publishedAt: null,
      filledAt: null,
      startedAt: null,
      completedAt: null,
      version: 0,
    }
    getDb().campaigns.push(c)
    audit(user.name, 'campaign.create', `campaign/${c.id}`, null, { title: c.title, amountPerVehicle: c.amountPerVehicle })
    return c
  }),

  route.put('/campaigns/:id', async ({ user, params, body }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const c = campaignFor(user, params.id)
    if (c.status !== 'DRAFT') throw campaignRule('Depois de publicada, a campanha não pode ser alterada: cancele-a e crie outra.')
    if (body.version !== c.version) throw conflict('A campanha foi alterada por outra pessoa. Recarregue para ver a versão atual.', 'conflict')
    const agency = org(user.orgId)
    validateCampaign(body, agency)
    const before = { ...c }
    const fields = await fromInput(body, agency, c)
    Object.assign(c, body, fields, {
      conditions: body.conditions ?? '',
      quote: quoteFor({ ...body, ...fields }, c.agencyOrgId),
      ...companyDefaults(c.agencyOrgId, body.removal ?? null),
      version: c.version + 1,
    })
    c.amountPerVehicle = c.quote!.amountPerVehicle
    c.monthlyAmount = c.quote!.monthlyAmount
    audit(user.name, 'campaign.update', `campaign/${c.id}`, { amountPerVehicle: before.amountPerVehicle }, { amountPerVehicle: c.amountPerVehicle })
    return c
  }),

  route.post('/campaigns/:id/publish', async ({ user, params }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const d = getDb()
    const c = campaignFor(user, params.id)
    if (c.status !== 'DRAFT') throw campaignRule('A campanha já foi publicada.')
    if (org(user.orgId).approval !== 'APPROVED') throw campaignRule('Só contas validadas pela Via Media podem publicar campanhas.')
    if (c.startsOn < nowIso().slice(0, 10)) throw campaignRule('A data de início já passou: altere as datas antes de publicar.')
    if (!planHas(agencyPlan(d, c.agencyOrgId), 'CATEGORIES') && c.categories.some((k) => k !== 'STANDARD'))
      throw campaignRule('O seu plano só inclui a categoria Standard: altere as categorias antes de publicar.')
    // Quem paga aos participantes segue o plano em vigor ao publicar (o plano pode ter mudado desde o rascunho).
    c.paymentBy = org(c.agencyOrgId).servicePackage === 'PLATFORM_ONLY' ? 'AGENCY' : 'VIA_MEDIA'
    const terms = {
      agency: c.agencyName,
      advertiser: c.advertiserName,
      title: c.title,
      audience: AUDIENCE[c.audience ?? 'ALL'].label,
      amountPerVehicle: c.amountPerVehicle,
      amountPerMonth: c.monthlyAmount,
      vat: 'Valores sem IVA: acresce IVA à taxa de 23%, exceto para quem está isento.',
      paymentPlan: c.paymentPlan,
      period: [c.startsOn, c.endsOn],
      vehiclesRequired: c.vehiclesRequired,
      categories: c.categories,
      zones: c.zones,
      zone: c.targetZone,
      paymentBy: c.paymentBy,
      applicationTypes: c.applicationTypes,
      vinylSize: c.vinylSize,
      installation: c.installation,
      removal: c.removal,
      removalConditions: c.removalConditions,
      claimDays: c.claimDays,
      conditions: c.conditions,
      installRules: c.installRules,
      damageRule: DAMAGE_POLICY[c.damagePolicy].rule,
      payment: `${paymentPlanText(c.paymentPlan)}. A fatura-recibo ou o recibo verde é carregado a partir dessa data, e o pagamento é disponibilizado em até 5 dias úteis.`,
    }
    c.snapshot = { version: 1, terms, sha256: await sha256Hex(canonicalJson(terms)), frozenAt: nowIso() }
    c.status = 'OPEN'
    c.publishedAt = nowIso()
    // O plano em vigor fica congelado na campanha: o preço por carro e as confirmações de no-show.
    const plan = agencyPlan(d, c.agencyOrgId)
    c.planName = plan.name
    c.planFeePerVehicle = plan.pricePerVehicle
    c.noShowChecks = planHas(plan, 'NO_SHOW')
    c.version++
    emit(c.id, 'CampaignPublished', `Campanha publicada; contrato v1 congelado (SHA-256 ${c.snapshot.sha256.slice(0, 12)}…)`)

    // MatchingService: frotas e independentes com veículos elegíveis por categoria e zona, ordenados por reputação.
    const eligibleOrgs = d.orgs
      .filter((o) => (o.type === 'FLEET' || o.type === 'INDEPENDENT') && o.approval === 'APPROVED' && audienceAllows(c, o.type))
      .filter((o) => d.vehicles.some((v) => v.ownerOrgId === o.id && !vehicleIneligibility(v, c, d.campaigns, d.cvs)))
      .sort((a, b) => (b.reputation ?? 0) - (a.reputation ?? 0))
    for (const o of eligibleOrgs)
      notify(
        usersOfOrg(o.id, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER']),
        'Nova campanha disponível',
        `${c.advertiserName} — ${c.title}: ${c.vehiclesRequired} veículos, ${c.monthlyAmount.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} € + IVA por mês em cada veículo.`,
        o.type === 'FLEET' ? `/fleet/campaigns/${c.id}` : `/driver/campaigns/${c.id}`,
      )
    emit(c.id, 'MatchingDone', `${eligibleOrgs.length} contas elegíveis notificadas (push + e-mail)`)

    // Fluxo financeiro entre empresas, registado para controlo (não processado pela plataforma).
    const platform = d.orgs.find((o) => o.type === 'PLATFORM')!
    const agency = org(c.agencyOrgId)
    const title = `${c.advertiserName.split(',')[0]} — ${c.title}`
    // O valor que a marca paga é combinado com a empresa de publicidade: fica por indicar até ela o preencher.
    if (!agency.directBrand)
      d.receivables.push({
        id: newId(),
        campaignId: c.id,
        campaignTitle: title,
        leg: 'BRAND_TO_AGENCY',
        fromName: c.advertiserName,
        toName: agency.name,
        toIban: agency.iban,
        amount: 0,
        dueOn: c.installation.date,
        status: 'PENDING',
        paidAt: null,
        proofName: null,
      })
    // Com os pagamentos pela Via Media no plano, a empresa de publicidade paga à Via Media o valor dos participantes
    // de cada prestação. A gestão da Via Media é cobrada à parte, pelo plano, quando a campanha ativa.
    if (c.paymentBy === 'VIA_MEDIA') {
      const dates = installmentDates(c)
      dates.forEach((dueOn, i) =>
        d.receivables.push({
          id: newId(),
          campaignId: c.id,
          campaignTitle: dates.length > 1 ? `${title} (${i + 1}/${dates.length})` : title,
          leg: 'AGENCY_TO_PLATFORM',
          installment: i + 1,
          fromName: agency.name,
          toName: platform.name,
          toIban: platform.iban,
          amount: Math.round(installmentAmount(c) * c.vehiclesRequired * 100) / 100,
          dueOn,
          status: 'PENDING',
          paidAt: null,
          proofName: null,
        }),
      )
    }
    audit(user.name, 'campaign.publish', `campaign/${c.id}`, { status: 'DRAFT' }, { status: 'OPEN', sha256: c.snapshot.sha256 })
    return c
  }),

  route.post('/campaigns/:id/cancel', ({ user, params }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'PLATFORM_ADMIN')
    const d = getDb()
    const c = campaignFor(user, params.id)
    if (!['DRAFT', 'OPEN', 'FILLED'].includes(c.status)) throw conflict('Campanhas em instalação ou ativas não podem ser canceladas aqui.')
    c.status = 'CANCELLED'
    for (const cv of d.cvs.filter((x) => x.campaignId === c.id && OCCUPYING.includes(x.status))) {
      cv.status = 'RELEASED'
      notify(usersOfOrg(cv.orgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER']), 'Campanha cancelada', `${c.title} foi cancelada; ${cv.plate} ficou livre.`, null)
    }
    audit(user.name, 'campaign.cancel', `campaign/${c.id}`, null, { status: 'CANCELLED' })
    return c
  }),

  route.get('/campaigns/:id/eligible-vehicles', ({ user, params }) => {
    requireRoles(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER')
    const d = getDb()
    const c = campaignFor(user, params.id)
    const own = visibleVehicles(user).map((v) => ({ vehicle: v, reason: vehicleIneligibility(v, c, d.campaigns, d.cvs), linked: null }))
    if (!hasRole(user, 'FLEET_MANAGER')) return own
    // Carros dos independentes associados à frota: entram por convite, e o motorista aceita na app.
    const linked = d.fleetLinks
      .filter((l) => l.fleetOrgId === user.orgId)
      .flatMap((l) =>
        d.vehicles
          .filter((v) => v.ownerOrgId === l.independentOrgId)
          .map((v) => ({
            vehicle: v,
            reason:
              vehicleIneligibility(v, c, d.campaigns, d.cvs) ??
              (d.campaignInvites.some((i) => i.campaignId === c.id && i.vehicleId === v.id && i.status === 'PENDING')
                ? 'já tem um convite à espera de resposta'
                : null),
            linked: { userId: l.userId, userName: d.users.find((u) => u.id === l.userId)?.name ?? '' },
          })),
      )
    return [...own, ...linked]
  }),

  // --- dashboard da agência e da marca (8.2: as quatro consultas correm em paralelo na API real) --
  route.get('/campaigns/:id/dashboard', ({ user, params }) => {
    if (!isAgency(user) && !isBrand(user) && !isPlatform(user)) throw forbidden()
    const d = getDb()
    const c = campaignFor(user, params.id)
    const rows = d.cvs.filter((cv) => cv.campaignId === c.id)
    const kmByDayMap: Record<string, number> = {}
    for (const cv of rows) for (const [day, km] of Object.entries(cv.dailyKm)) kmByDayMap[day] = (kmByDayMap[day] ?? 0) + km
    const daysTotal = campaignDays(c.startsOn, c.endsOn)
    const elapsed = Math.max(0, Math.min(daysTotal, Math.floor((nowMs() - Date.parse(c.startsOn)) / 86_400_000)))
    const dash: CampaignDashboard = {
      campaign: forViewer(user, c),
      slots: {
        contracted: c.vehiclesRequired,
        confirmed: rows.filter((r) => OCCUPYING.includes(r.status) || ['REMOVED', 'COMPLETED', 'INCIDENT'].includes(r.status)).length,
        installed: rows.filter((r) => r.installedAt).length,
        active: rows.filter((r) => r.status === 'ACTIVE').length,
        pending: rows.filter((r) => ['RESERVED', 'AWAITING_CONFIRMATION', 'CONFIRMED', 'FINAL_CONFIRMED'].includes(r.status)).length,
        noShows: rows.filter((r) => r.status === 'NO_SHOW').length,
        released: rows.filter((r) => r.status === 'RELEASED').length,
      },
      kmTotal: Math.round(Object.values(kmByDayMap).reduce((s, k) => s + k, 0)),
      kmByDay: Object.entries(kmByDayMap)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, km]) => ({ date, km: Math.round(km) })),
      // Mais simples do que por concelho: a quilometragem de cada matrícula e o total.
      kmByPlate: rows
        .filter((cv) => cv.installedAt)
        .map((cv) => ({
          plate: cv.plate,
          km: Math.round(Object.values(cv.dailyKm).reduce((s, k) => s + k, 0)),
          installedAt: cv.installedAt,
          photos: d.photos.filter((p) => p.campaignVehicleId === cv.id && ['PRE_INSTALL', 'POST_INSTALL'].includes(p.kind)).length,
        }))
        .sort((a, b) => b.km - a.km),
      daysRemaining: c.status === 'COMPLETED' ? 0 : Math.max(0, daysTotal - elapsed),
      daysTotal,
      events: d.events
        .filter((e) => e.campaignId === c.id && (!isBrand(user) || BRAND_EVENTS.has(e.type)))
        .sort((a, b) => b.at.localeCompare(a.at))
        .map((e) => ({ at: e.at, type: e.type, message: e.message })),
      // As fotos de cada carro carregam à parte, ao abrir a matrícula: campanhas com centenas de carros ficam leves.
      photos: [],
    }
    if (isBrand(user)) dash.brandPayment = brandPaymentOf(c)
    else {
      dash.confirmation = {
        unconfirmed: rows.filter((r) => r.status === 'AWAITING_CONFIRMATION').map((r) => r.plate),
        openSlots: Math.max(0, c.vehiclesRequired - c.vehiclesConfirmed),
      }
      dash.damages = rows.flatMap((r) => (r.damages ?? []).map((x) => ({ ...x, plate: r.plate })))
      dash.receipts = d.payouts
        .filter((p) => p.campaignId === c.id && p.invoice)
        .map((p) => ({
          payoutId: p.id,
          beneficiaryName: p.beneficiaryName,
          fileName: p.invoice!.fileName,
          fileId: p.invoice!.fileId ?? null,
          amount: p.invoice!.amount,
          uploadedAt: p.invoice!.uploadedAt,
          status: p.status,
        }))
      const offers = d.offers.filter((o) => o.campaignId === c.id)
      const orgsWith = (list: Offer[]) => new Set(list.map((o) => o.orgId)).size
      dash.participation = {
        notified: d.orgs.filter(
          (o) =>
            (o.type === 'FLEET' || o.type === 'INDEPENDENT') &&
            (offers.some((x) => x.orgId === o.id) ||
              d.vehicles.some((v) => v.ownerOrgId === o.id && v.categories.some((k) => c.categories.includes(k)) && inCampaignZone(v, c))),
        ).length,
        offered: orgsWith(offers),
        accepted: orgsWith(offers.filter((o) => o.acceptance)),
        assigned: orgsWith(offers.filter((o) => o.status === 'VEHICLES_ASSIGNED')),
      }
    }
    // Sem o rastreio por quilometragem no plano da empresa de publicidade, a marca e a agência não veem os km.
    dash.kmTracking = kmTracking(user, c)
    if (!dash.kmTracking) Object.assign(dash, { kmTotal: 0, kmByDay: [], kmByPlate: dash.kmByPlate.map((x) => ({ ...x, km: 0 })) })
    return dash
  }),

  /** Fotos antes e depois de um carro da campanha, sem metadados pessoais na cópia exibida. */
  route.get('/campaigns/:id/photos', ({ user, params, url }) => {
    if (!isAgency(user) && !isBrand(user) && !isPlatform(user)) throw forbidden()
    const c = campaignFor(user, params.id)
    const plate = url.searchParams.get('plate')
    const d = getDb()
    const cv = d.cvs.find((x) => x.campaignId === c.id && x.plate === plate)
    if (!cv) return []
    return d.photos
      .filter((p) => p.campaignVehicleId === cv.id && ['PRE_INSTALL', 'POST_INSTALL'].includes(p.kind))
      .map((p) => ({ ...p, gps: null, takenBy: '—' }))
  }),

  /** Posição ao vivo com atraso e sem identificação do motorista (RGPD). */
  route.get('/campaigns/:id/positions', ({ user, params }) => {
    if (!isAgency(user) && !isBrand(user) && !isPlatform(user)) throw forbidden()
    const c = campaignFor(user, params.id)
    if (!kmTracking(user, c)) return []
    return getDb()
      .cvs.filter((cv) => cv.campaignId === c.id && cv.status === 'ACTIVE' && cv.lastPos)
      .map((cv): VehiclePosition => ({
        ref: ref(cv),
        plate: cv.plate,
        kmTotal: Math.round(Object.values(cv.dailyKm).reduce((s, k) => s + k, 0)),
        category: cv.category,
        lat: cv.lastPos!.lat,
        lng: cv.lastPos!.lng,
        at: cv.lastPos!.at,
      }))
  }),

  route.get('/campaigns/:id/report', ({ user, params }) => {
    if (!isAgency(user) && !isBrand(user) && !isPlatform(user)) throw forbidden()
    const d = getDb()
    const c = campaignFor(user, params.id)
    const rows = d.cvs.filter((cv) => cv.campaignId === c.id && cv.installedAt)
    const report: CampaignReport = {
      campaign: forViewer(user, c),
      generatedAt: nowIso(),
      vehicles: rows.map((cv) => ({
        ref: ref(cv),
        plate: cv.plate,
        category: cv.category,
        installedAt: cv.installedAt,
        removedAt: cv.removedAt,
        km: Math.round(Object.values(cv.dailyKm).reduce((s, k) => s + k, 0)),
        photos: d.photos.filter((p) => p.campaignVehicleId === cv.id && p.kind === 'POST_INSTALL').map((p) => ({ ...p, gps: null, takenBy: '—' })),
      })),
      kmTotal: Math.round(rows.reduce((s, cv) => s + Object.values(cv.dailyKm).reduce((a, k) => a + k, 0), 0)),
    }
    report.kmTracking = kmTracking(user, c)
    if (!report.kmTracking) Object.assign(report, { kmTotal: 0, vehicles: report.vehicles.map((v) => ({ ...v, km: 0 })) })
    return report
  }),

  // --- oferta, aceitação de termos e indicação de matrículas --------------------------------------
  route.get('/offers', ({ user, url }) => {
    const d = getDb()
    const campaignId = url.searchParams.get('campaignId')
    let list = d.offers
    if (!isPlatform(user)) {
      if (!isSupplier(user)) throw forbidden()
      list = list.filter((o) => o.orgId === user.orgId)
    }
    return campaignId ? list.filter((o) => o.campaignId === campaignId) : list
  }),

  route.post('/campaigns/:id/offers', ({ user, params, body }) => {
    requireRoles(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER')
    requireApproved(user)
    const d = getDb()
    const c = campaignFor(user, params.id)
    if (!acceptsParticipants(c))
      throw conflict(c.enrollmentClosed ? 'As inscrições fecharam 24 h antes da instalação.' : 'A campanha não está a aceitar ofertas.')
    if (!audienceAllows(c, org(user.orgId).type)) throw forbidden(`Esta campanha é para: ${AUDIENCE[c.audience ?? 'ALL'].label.toLowerCase()}.`)
    const existing = d.offers.find((o) => o.campaignId === c.id && o.orgId === user.orgId && ['PLEDGED', 'ACCEPTED'].includes(o.status))
    if (existing) return existing
    const n = hasRole(user, 'INDEPENDENT_DRIVER') ? 1 : Number(body.vehiclesOffered)
    if (!Number.isInteger(n) || n < 1) throw badRequest('Indique quantos veículos disponibiliza.')
    if (hasRole(user, 'INDEPENDENT_DRIVER')) {
      // O independente participa com o próprio veículo: confirma já a elegibilidade para não aceitar em vão.
      const v = d.vehicles.find((x) => x.ownerOrgId === user.orgId)
      if (!v) throw conflict('Registe primeiro o seu veículo.', 'NO_VEHICLE')
      const why = vehicleIneligibility(v, c, d.campaigns, d.cvs)
      if (why) throw conflict(`${v.plate}: ${why}.`, 'VEHICLE_NOT_ELIGIBLE')
    }
    if (c.vehiclesConfirmed >= c.vehiclesRequired) throw conflict('Esta campanha já não tem vagas.', 'NO_SLOTS_AVAILABLE')
    const offer: Offer = {
      id: newId(),
      campaignId: c.id,
      orgId: user.orgId,
      orgName: org(user.orgId).name,
      vehiclesOffered: n,
      status: 'PLEDGED',
      acceptance: null,
      createdAt: nowIso(),
    }
    d.offers.push(offer)
    audit(user.name, 'offer.pledge', `offer/${offer.id}`, null, { vehiclesOffered: n })
    return offer
  }),

  // Matrículas, termos e reserva de uma só vez. Até aqui nada fica gravado: a campanha só passa para
  // "Em que participo" quando a reserva é feita, e uma falha (sem vagas, carro ocupado) não deixa nada a meio.
  route.post('/campaigns/:id/participate', ({ user, params, body }) => {
    requireRoles(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER')
    requireApproved(user)
    const d = getDb()
    const c = campaignFor(user, params.id)
    if (!acceptsParticipants(c))
      throw conflict(c.enrollmentClosed ? 'As inscrições fecharam 24 h antes da instalação.' : 'A campanha não está a aceitar ofertas.')
    if (!audienceAllows(c, org(user.orgId).type)) throw forbidden(`Esta campanha é para: ${AUDIENCE[c.audience ?? 'ALL'].label.toLowerCase()}.`)
    const mine = d.offers.filter((o) => o.campaignId === c.id && o.orgId === user.orgId)
    if (mine.some((o) => o.status === 'ACCEPTED')) throw conflict('Os termos desta campanha já foram aceites: indique as matrículas.')
    let ids: string[] = Array.isArray(body.vehicleIds) ? body.vehicleIds.map(String) : []
    if (hasRole(user, 'INDEPENDENT_DRIVER')) {
      const v = d.vehicles.find((x) => x.ownerOrgId === user.orgId)
      if (!v) throw conflict('Registe primeiro o seu veículo.', 'NO_VEHICLE')
      ids = [v.id]
    }
    if (!ids.length) throw badRequest('Escolha pelo menos uma matrícula.')
    // Carros de independentes associados: não se reservam já, seguem como convite e o motorista aceita na app.
    const links = hasRole(user, 'FLEET_MANAGER') ? d.fleetLinks.filter((l) => l.fleetOrgId === user.orgId) : []
    const linkOf = (id: string) => links.find((l) => l.independentOrgId === d.vehicles.find((v) => v.id === id)?.ownerOrgId)
    const linkedIds = ids.filter((id) => !!linkOf(id))
    const ownIds = ids.filter((id) => !linkOf(id))
    for (const id of linkedIds) {
      const v = find(d.vehicles, id, 'Veículo')
      const why = vehicleIneligibility(v, c, d.campaigns, d.cvs)
      if (why) throw conflict(`${v.plate}: ${why}.`, 'VEHICLE_NOT_ELIGIBLE')
    }
    // Uma oferta antiga deixada a meio é retomada em vez de duplicada.
    const pending = mine.find((o) => o.status === 'PLEDGED')
    const offer: Offer = pending ?? {
      id: newId(),
      campaignId: c.id,
      orgId: user.orgId,
      orgName: org(user.orgId).name,
      vehiclesOffered: ids.length,
      status: 'PLEDGED',
      acceptance: null,
      createdAt: nowIso(),
    }
    const before = { vehiclesOffered: offer.vehiclesOffered, status: offer.status, acceptance: offer.acceptance }
    Object.assign(offer, { vehiclesOffered: ownIds.length, status: 'ACCEPTED', acceptance: acceptanceFor(user, c) })
    let result: ReturnType<typeof assign>
    try {
      result = ownIds.length ? assign(user, offer, ownIds) : { offer: Object.assign(offer, { status: 'VEHICLES_ASSIGNED' as const }), campaignVehicles: [] }
    } catch (e) {
      Object.assign(offer, before)
      throw e
    }
    if (!pending) d.offers.push(offer)
    const fleetName = org(user.orgId).name
    for (const id of linkedIds) {
      const v = find(d.vehicles, id, 'Veículo')
      const link = linkOf(id)!
      const invite: CampaignInvite = {
        id: newId(),
        campaignId: c.id,
        campaignTitle: c.title,
        advertiserName: c.advertiserName,
        startsOn: c.startsOn,
        endsOn: c.endsOn,
        installation: c.installation,
        fleetOrgId: user.orgId,
        fleetName,
        userId: link.userId,
        userName: d.users.find((u) => u.id === link.userId)?.name ?? '',
        vehicleId: v.id,
        plate: v.plate,
        status: 'PENDING',
        createdAt: nowIso(),
        answeredAt: null,
      }
      d.campaignInvites.push(invite)
      notify([link.userId], 'Convite para uma campanha', `${fleetName} convidou-o para "${c.title}" pela frota. Responda na app.`, '/driver')
    }
    audit(user.name, 'offer.accept_terms', `offer/${offer.id}`, { status: before.status }, { status: 'ACCEPTED', snapshotSha256: c.snapshot!.sha256 })
    return { ...result, invited: linkedIds.length }
  }),

  /**
   * O independente associado aceita participar pela frota: o carro fica reservado na participação da frota, que
   * recebe o pagamento e acerta com ele. Recusar não tem consequências.
   */
  route.post('/me/campaign-invites/:id/answer', ({ user, params, body }) => {
    requireRoles(user, 'INDEPENDENT_DRIVER')
    const d = getDb()
    const inv = find(d.campaignInvites, params.id, 'Convite')
    if (inv.userId !== user.id) throw forbidden()
    if (inv.status !== 'PENDING') throw conflict('Este convite já foi respondido.')
    const managers = usersOfOrg(inv.fleetOrgId, ['FLEET_MANAGER'])
    if (!body.accept) {
      Object.assign(inv, { status: 'DECLINED', answeredAt: nowIso() })
      notify(managers, 'Convite recusado', `${user.name} não vai participar em "${inv.campaignTitle}" (${inv.plate}).`, `/fleet/campaigns/${inv.campaignId}`)
      return inv
    }
    const c = find(d.campaigns, inv.campaignId)
    if (!acceptsParticipants(c)) throw conflict(c.enrollmentClosed ? 'As inscrições desta campanha já fecharam.' : 'A campanha já não aceita participantes.')
    const offer = d.offers.find((o) => o.campaignId === c.id && o.orgId === inv.fleetOrgId && o.status === 'VEHICLES_ASSIGNED')
    if (!offer) throw conflict('A frota já não participa nesta campanha.')
    const before = { status: offer.status, vehiclesOffered: offer.vehiclesOffered }
    Object.assign(offer, { status: 'ACCEPTED', vehiclesOffered: offer.vehiclesOffered + 1 })
    try {
      assign(user, offer, [inv.vehicleId], inv.fleetOrgId)
    } catch (e) {
      Object.assign(offer, before)
      throw e
    }
    Object.assign(inv, { status: 'ACCEPTED', answeredAt: nowIso() })
    notify(managers, 'Convite aceite', `${user.name} aceitou: ${inv.plate} está reservado em "${c.title}" pela frota.`, `/fleet/campaigns/${c.id}`)
    return inv
  }),

  route.post('/offers/:id/accept', ({ user, params }) => {
    const d = getDb()
    const offer = find(d.offers, params.id, 'Oferta')
    if (offer.orgId !== user.orgId) throw forbidden()
    if (offer.status !== 'PLEDGED') throw conflict('Os termos desta oferta já foram aceites.')
    const c = find(d.campaigns, offer.campaignId)
    offer.status = 'ACCEPTED'
    offer.acceptance = acceptanceFor(user, c)
    audit(user.name, 'offer.accept_terms', `offer/${offer.id}`, { status: 'PLEDGED' }, { status: 'ACCEPTED', snapshotSha256: c.snapshot!.sha256 })
    // O independente indica o próprio veículo automaticamente.
    if (hasRole(user, 'INDEPENDENT_DRIVER')) {
      const v = d.vehicles.find((x) => x.ownerOrgId === user.orgId)
      if (v) assign(user, offer, [v.id])
    }
    return offer
  }),

  route.put('/offers/:id/vehicles', ({ user, params, body }) => {
    requireRoles(user, 'FLEET_MANAGER', 'PLATFORM_ADMIN')
    const offer = find(getDb().offers, params.id, 'Oferta')
    if (offer.orgId !== user.orgId && !isPlatform(user)) throw forbidden()
    return assign(user, offer, body.vehicleIds ?? [])
  }),

  route.get('/campaign-vehicles', ({ user, url }) => {
    const campaignId = url.searchParams.get('campaignId')
    return visibleCvs(user)
      .filter((cv) => !campaignId || cv.campaignId === campaignId)
      .map(toCampaignVehicle)
      .map((cv) => forViewerCv(user, cv))
  }),

  route.get('/campaign-vehicles/:id', ({ user, params }) => {
    return forViewerCv(user, toCampaignVehicle(cvFor(user, params.id)))
  }),

  // --- confirmação 72h (o lembrete de 24h não pede resposta) ------------------------------------------------------------------------
  route.post('/campaign-vehicles/:id/confirm', ({ user, params, body }) => {
    // Na frota quem decide é o gestor: o carro é da empresa, o motorista não aceita nem recusa.
    if (!hasRole(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER')) throw forbidden()
    const d = getDb()
    const cv = cvFor(user, params.id)
    const c = find(d.campaigns, cv.campaignId)
    const accept = body.answer === 'ACCEPT'
    const before = cv.status
    if (body.stage === 'T48') {
      if (cv.status !== 'AWAITING_CONFIRMATION') throw conflict('Esta confirmação já não está pendente.', 'ILLEGAL_TRANSITION')
      cv.t48 = { ...cv.t48, answeredAt: nowIso(), answer: accept ? 'ACCEPTED' : 'DECLINED' }
      if (accept) cv.status = 'CONFIRMED'
      else releaseSlot(cv, nowMs(), 'recusou a confirmação de 72h')
    } else throw badRequest('Só a confirmação de 72 h pede resposta: 24 h antes é um lembrete.')
    cv.statusChangedAt = nowIso()
    audit(user.name, `confirmation.${body.stage}.${accept ? 'accept' : 'decline'}`, `campaign_vehicle/${cv.id}`, { status: before }, { status: cv.status })
    emit(
      c.id,
      accept ? 'ConfirmationAccepted' : 'ConfirmationDeclined',
      `${cv.plate}: ${accept ? 'confirmou' : 'recusou'} (${body.stage === 'T48' ? '72h' : '24h'})`,
    )
    if (accept && body.stage === 'T24' && cv.driverId && cv.driverId !== user.id)
      notify([cv.driverId], 'Instalação confirmada', `${cv.plate}: ${cv.slot.date} às ${cv.slot.time} em ${cv.slot.location}.`, '/driver')
    return toCampaignVehicle(cv)
  }),

  route.post('/campaign-vehicles/:id/withdraw', ({ user, params, body }) => {
    if (!hasRole(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER')) throw forbidden()
    const d = getDb()
    const cv = cvFor(user, params.id)
    const reason = String(body.reason ?? '').trim()
    if (reason.length < 10) throw badRequest('Explique o motivo (mínimo 10 caracteres).', { reason: 'Motivo obrigatório.' })
    const beforeInstall = !cv.installedAt
    // O comprovativo só é exigido a meio da campanha, com o vinil já aplicado.
    if (!beforeInstall && !body.attachmentName && String(body.declaration ?? '').trim().length < 20)
      throw badRequest('A campanha já está a decorrer: anexe um comprovativo ou escreva uma declaração.', {
        declaration: 'Comprovativo ou declaração escrita.',
      })
    if (!OCCUPYING.includes(cv.status)) throw conflict('Este veículo já não está ativo na campanha.')
    const c = find(d.campaigns, cv.campaignId)
    if (beforeInstall) releaseSlot(cv, nowMs(), 'desistência comunicada')
    else {
      cv.status = 'INCIDENT'
      cv.statusChangedAt = nowIso()
    }
    const w = {
      id: newId(),
      campaignVehicleId: cv.id,
      plate: cv.plate,
      campaignTitle: c.title,
      orgName: cv.orgName,
      userId: user.id,
      userName: user.name,
      reason,
      attachmentName: body.attachmentName ?? null,
      declaration: body.declaration ?? null,
      status: 'PENDING' as const,
      createdAt: nowIso(),
    }
    d.withdrawals.push(w)
    notify(platformUsers('PLATFORM_ADMIN'), 'Desistência para analisar', `${cv.orgName}: ${cv.plate} saiu de "${c.title}".`, '/admin/problems?tab=w')
    audit(user.name, 'campaign_vehicle.withdraw', `campaign_vehicle/${cv.id}`, null, { reason })
    return w
  }),
]

/** O que fica guardado da aceitação: o hash dos termos congelados, o IP, o dispositivo, quem e quando. */
function acceptanceFor(user: User, c: Campaign): NonNullable<Offer['acceptance']> {
  return {
    snapshotSha256: c.snapshot!.sha256,
    snapshotVersion: c.snapshot!.version,
    ip: '85.243.' + Math.floor(Math.random() * 255) + '.' + Math.floor(Math.random() * 255),
    userAgent: navigator.userAgent.slice(0, 120),
    acceptedAt: nowIso(),
    acceptedBy: user.name,
  }
}

/** `viaFleet`: o carro é de um independente associado, mas a participação (e o pagamento) é da frota. */
function assign(user: User, offer: Offer, vehicleIds: string[], viaFleet?: string) {
  const d = getDb()
  const c = find(d.campaigns, offer.campaignId)
  const vehicles = vehicleIds.map((id) => {
    const v = find(d.vehicles, id, 'Veículo')
    return viaFleet ? { ...v, ownerOrgId: viaFleet } : v
  })
  const created = reserveVehicles({ campaign: c, offer, vehicles, allCampaigns: d.campaigns, allCampaignVehicles: d.cvs, newId, now: nowIso() })
  d.cvs.push(...created.map((cv) => ({ ...cv, dailyKm: {}, cityKm: {}, lastPos: null, trackedUntil: null })))
  offer.status = 'VEHICLES_ASSIGNED'
  if (c.vehiclesConfirmed === c.vehiclesRequired) {
    c.status = 'FILLED'
    c.filledAt = nowIso()
    emit(c.id, 'CampaignFilled', 'Todas as vagas preenchidas')
    notifyCampaignOwners(c, 'Vagas preenchidas', `${c.advertiserName} — ${c.title}: ${c.vehiclesRequired}/${c.vehiclesRequired} veículos confirmados.`)
  }
  emit(c.id, 'VehiclesReserved', `${offer.orgName}: ${created.length} veículo(s) reservado(s)`)
  for (const cv of created)
    if (cv.driverId && cv.driverId !== user.id)
      notify(
        [cv.driverId],
        'Indicado para uma campanha',
        `${cv.plate} vai participar em "${c.title}". Instalação a ${cv.slot.date} às ${cv.slot.time}.`,
        '/driver',
      )
  audit(user.name, 'offer.assign_vehicles', `offer/${offer.id}`, null, { plates: created.map((cv) => cv.plate) })
  return { offer, campaignVehicles: created }
}
