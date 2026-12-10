import { http, HttpResponse } from 'msw'
import type {
  DocumentKind,
  DriverPayment,
  FleetRepasse,
  InventoryKmRow,
  RepasseCampaign,
  RepasseDriver,
  InventoryRow,
  PlatformDocument,
  User,
  Vehicle,
  VehicleInput,
  VehicleRequest,
  FleetInvite,
  BodyTypeOption,
  CatalogBrand,
  Category,
} from '@/shared/api/types'
import { DOC_KIND } from '@/shared/lib/format'
import { compactIban, isEmail, isPlate, isValidIban, isValidNif, phoneProblem } from '@/shared/lib/fields'
import { allModels, CAMPAIGN_CAT, categoriesFor, MAX_AGE, modelCategories, modelsOf } from '@/shared/lib/vehicleCatalog'
import { uploadIdFor } from '@/shared/lib/fileStore'
import { audit, getDb, newId, notify, nowIso, nowMs, org, persist, platformUsers, usersOfOrg } from '../db'
import { Accepted, badRequest, conflict, find, forbidden, hasRole, isPlatform, requireRoles, route } from './http'

export const PLATE_RE = /^[A-Z0-9]{2}-[A-Z0-9]{2}-[A-Z0-9]{2}$/
export const VEHICLE_DOCS: DocumentKind[] = ['CERTIFICADO_MATRICULA']
/** Documentos com frente e verso, como nos formulários da Austera. */
export const TWO_SIDED: DocumentKind[] = ['CERTIFICADO_MATRICULA', 'CARTAO_CIDADAO', 'ID_GERENTE']
const COMPANY_DOCS: DocumentKind[] = ['CERTIDAO_PERMANENTE', 'ID_GERENTE']

/** Modelo fora da lista, ano por indicar ou carro velho demais para todas as categorias do modelo (8 anos; 6 no Black). */
function catalogProblem(brand: string, model: string, year: number): { field: 'model' | 'year'; message: string } | null {
  if (!modelsOf(brand).includes(model)) return { field: 'model', message: 'Escolha um modelo da lista.' }
  if (!Number.isInteger(year) || year < 1990 || year > new Date().getFullYear() + 1) return { field: 'year', message: 'Indique o ano do carro.' }
  if (!modelCategories(brand, model).length) return { field: 'model', message: 'Este modelo não faz nenhuma categoria da lista da Uber.' }
  if (!categoriesFor(brand, model, year).length) return { field: 'year', message: `Carro com mais de ${MAX_AGE} anos: já não faz nenhuma categoria.` }
  return null
}

/** Escopo de veículos: frota vê a sua, independente o seu, motorista de frota só o atribuído, plataforma tudo. */
export function visibleVehicles(user: User): Vehicle[] {
  const d = getDb()
  if (isPlatform(user)) return d.vehicles
  if (hasRole(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER')) return d.vehicles.filter((v) => v.ownerOrgId === user.orgId)
  if (hasRole(user, 'FLEET_DRIVER')) return d.vehicles.filter((v) => v.driverId === user.id)
  throw forbidden()
}

/** O motorista fica só neste veículo, e as participações em curso passam a ser dele. */
function setVehicleDriver(v: Vehicle, driver: User | null) {
  const d = getDb()
  for (const other of d.vehicles)
    if (driver && other.driverId === driver.id && other.id !== v.id) {
      other.driverId = null
      other.driverName = null
    }
  v.driverId = driver?.id ?? null
  v.driverName = driver?.name ?? null
  v.version++
  for (const cv of d.cvs)
    if (cv.vehicleId === v.id && !['COMPLETED', 'RELEASED', 'NO_SHOW', 'REJECTED_DAMAGE'].includes(cv.status)) {
      cv.driverId = v.driverId
      cv.driverName = v.driverName
    }
}

/** Formato e campos obrigatórios de um veículo; a matrícula repetida também conta como erro do campo no cadastro. */
export function checkVehicle(body: Partial<VehicleInput>) {
  const plate = String(body.plate ?? '')
    .toUpperCase()
    .trim()
  const errors: Record<string, string> = {}
  if (!isPlate(plate)) errors.plate = 'Use o formato XX-XX-XX.'
  else if (getDb().vehicles.some((v) => v.plate === plate)) errors.plate = `A matrícula ${plate} já está registada.`
  for (const f of ['brand', 'model', 'bodyType', 'district', 'municipality'] as const) if (!String(body[f] ?? '').trim()) errors[f] = 'Obrigatório.'
  if (!errors.brand) {
    const problem = catalogProblem(String(body.brand), String(body.model ?? ''), Number(body.year))
    if (problem) errors[problem.field] = problem.message
  }
  if (!String(body.certificateFrontName ?? '').trim() || !String(body.certificateBackName ?? '').trim())
    errors.certificate = 'Anexe a frente e o verso do certificado de matrícula.'
  return errors
}

/** Veículo novo fica com documentos pendentes até o certificado de matrícula ser aprovado. As categorias vêm da lista da Uber. */
export function addVehicle(ownerOrgId: string, driver: User | null, body: VehicleInput): Vehicle {
  const v: Vehicle = {
    id: newId(),
    ownerOrgId,
    plate: body.plate.toUpperCase().trim(),
    brand: body.brand,
    model: body.model,
    year: Number(body.year),
    bodyType: body.bodyType,
    categories: categoriesFor(body.brand, body.model, Number(body.year)),
    district: body.district,
    municipality: body.municipality,
    status: 'PENDING_DOCS',
    driverId: driver?.id ?? null,
    driverName: driver?.name ?? null,
    createdAt: nowIso(),
    version: 0,
  }
  const d = getDb()
  d.vehicles.push(v)
  const docId = newId()
  d.documents.push({
    id: docId,
    ownerType: 'VEHICLE',
    ownerId: v.id,
    ownerLabel: v.plate,
    orgId: ownerOrgId,
    kind: 'CERTIFICADO_MATRICULA',
    fileName: body.certificateFrontName,
    backFileName: body.certificateBackName,
    fileId: uploadIdFor(body.certificateFrontName),
    backFileId: uploadIdFor(body.certificateBackName),
    status: 'UPLOADED',
    check: null,
    uploadedAt: nowIso(),
  })
  verifyDocument(docId)
  return v
}

function latestDocs(ownerId: string): Map<DocumentKind, PlatformDocument> {
  const m = new Map<DocumentKind, PlatformDocument>()
  for (const doc of getDb()
    .documents.filter((x) => x.ownerId === ownerId)
    .sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt)))
    m.set(doc.kind, doc)
  return m
}

/** Veículo com todos os documentos aprovados passa a ACTIVE e entra no inventário potencial. */
export function refreshVehicleStatus(vehicleId: string) {
  const d = getDb()
  const v = d.vehicles.find((x) => x.id === vehicleId)
  if (!v || v.status === 'SUSPENDED') return
  const docs = latestDocs(v.id)
  const ok = VEHICLE_DOCS.every((k) => docs.get(k)?.status === 'APPROVED')
  if (ok && v.status === 'PENDING_DOCS') {
    v.status = 'ACTIVE'
    v.version++
    audit('worker', 'vehicle.activated', `vehicle/${v.id}`, { status: 'PENDING_DOCS' }, { status: 'ACTIVE' })
    notify(
      usersOfOrg(v.ownerOrgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER']),
      'Veículo ativo',
      `${v.plate} tem todos os documentos aprovados e já entra no inventário.`,
      null,
    )
  }
  if (!ok && v.status === 'ACTIVE') v.status = 'PENDING_DOCS'
}

/**
 * Sem análise automática por agora: cada documento enviado vai direto para revisão manual da Via Media, que aprova
 * ou rejeita com o motivo em Documentos.
 */
function toManualReview(doc: PlatformDocument) {
  doc.status = 'MANUAL_REVIEW'
  doc.check = null
  notify(
    platformUsers('PLATFORM_OPS'),
    'Documento por rever',
    `${doc.ownerLabel}: ${DOC_KIND[doc.kind]} enviado. Aprove ou rejeite em Documentos.`,
    '/admin/documents',
  )
}

export function verifyDocument(docId: string) {
  const doc = getDb().documents.find((x) => x.id === docId)
  if (doc && !('pendingUpload' in doc)) toManualReview(doc)
}

/** Documentos que ficaram em "Enviado" ou "Em verificação" (da análise automática antiga) passam a revisão manual. */
export function settleStaleChecks() {
  for (const doc of getDb().documents) {
    if ((doc.status === 'UPLOADED' || doc.status === 'VERIFYING') && !('pendingUpload' in doc)) toManualReview(doc)
  }
}

/** Os tipos de carroçaria da API: envia-se o `code`; os veículos da demonstração guardam o `label`. */
export const BODY_TYPES: BodyTypeOption[] = [
  { code: 'SEDAN', label: 'Sedan' },
  { code: 'HATCHBACK', label: 'Hatchback' },
  { code: 'STATION_WAGON', label: 'Carrinha' },
  { code: 'SUV', label: 'SUV' },
  { code: 'MPV', label: 'Monovolume' },
]

const CAMPAIGN_ORDER: Category[] = ['STANDARD', 'GREEN', 'PLUS', 'PREMIUM']

/** A lista da Uber e os modelos incluídos, no formato de `GET /vehicle-catalog`. */
export function catalogBrands(): CatalogBrand[] {
  const brands = new Map<string, CatalogBrand>()
  for (const m of allModels()) {
    const cats = new Set(m.categories.map((c) => CAMPAIGN_CAT[c]))
    const entry = brands.get(m.brand) ?? { brand: m.brand, models: [] }
    entry.models.push({ model: m.model, categories: CAMPAIGN_ORDER.filter((c) => cats.has(c)) })
    brands.set(m.brand, entry)
  }
  return [...brands.values()]
    .map((b) => ({ ...b, models: b.models.sort((x, y) => x.model.localeCompare(y.model, 'pt')) }))
    .sort((a, b) => a.brand.localeCompare(b.brand, 'pt'))
}

export const fleetHandlers = [
  route.get('/vehicles', ({ user }) => visibleVehicles(user)),

  route.get('/vehicles/:id', ({ user, params }) => {
    const v = visibleVehicles(user).find((x) => x.id === params.id)
    if (!v) throw forbidden()
    return v
  }),

  route.post('/vehicles', ({ user, body }) => {
    requireRoles(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER', 'PLATFORM_ADMIN')
    const d = getDb()
    const errors = checkVehicle(body)
    if (Object.keys(errors).length) throw badRequest('Verifique os campos do veículo.', errors)
    if (hasRole(user, 'INDEPENDENT_DRIVER') && d.vehicles.some((v) => v.ownerOrgId === user.orgId))
      throw conflict('O motorista independente regista apenas o próprio veículo.', 'ONE_VEHICLE_ONLY')
    const v = addVehicle(user.orgId, hasRole(user, 'INDEPENDENT_DRIVER') ? user : null, body)
    audit(user.name, 'vehicle.create', `vehicle/${v.id}`, null, { plate: v.plate, categories: v.categories })
    return v
  }),

  route.put('/vehicles/:id/driver', ({ user, params, body }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const d = getDb()
    const v = find(d.vehicles, params.id, 'Veículo')
    if (v.ownerOrgId !== user.orgId) throw forbidden()
    if (body.version !== undefined && body.version !== v.version) throw conflict('O veículo foi alterado por outra pessoa. Recarregue.', 'VERSION_CONFLICT')
    const driver = body.driverId ? find(d.users, body.driverId, 'Motorista') : null
    if (driver && (driver.orgId !== user.orgId || !driver.roles.includes('FLEET_DRIVER'))) throw forbidden('O motorista não pertence à frota.')
    const before = v.driverName
    setVehicleDriver(v, driver)
    audit(user.name, 'vehicle.assign_driver', `vehicle/${v.id}`, { driver: before }, { driver: v.driverName })
    if (driver) notify([driver.id], 'Veículo atribuído', `${v.plate} (${v.brand} ${v.model}) foi-lhe atribuído pela frota.`, '/driver')
    return v
  }),

  route.post('/vehicles/import', ({ user, body }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const d = getDb()
    const job = { id: newId(), status: 'RUNNING' as const, result: undefined as undefined | { created: number; errors: string[] } }
    d.jobs.push(job)
    const csv = String(body.csv ?? '')
    setTimeout(() => {
      const errors: string[] = []
      let created = 0
      csv
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .forEach((line, i) => {
          const cols = line.split(/[;,]/).map((c) => c.trim())
          if (i === 0 && /matr|plate/i.test(cols[0])) return
          const [plateRaw, brand, model, yearRaw, bodyType, district, municipality] = cols
          const plate = (plateRaw ?? '').toUpperCase()
          if (!PLATE_RE.test(plate)) return errors.push(`Linha ${i + 1}: matrícula "${plateRaw}" inválida`)
          if (d.vehicles.some((v) => v.plate === plate)) return errors.push(`Linha ${i + 1}: ${plate} já existe`)
          const year = Number(yearRaw)
          const problem = catalogProblem(brand ?? '', model ?? '', year)
          if (problem) return errors.push(`Linha ${i + 1}: ${brand} ${model} ${yearRaw}: ${problem.message}`)
          d.vehicles.push({
            id: newId(),
            ownerOrgId: user.orgId,
            plate,
            brand,
            model,
            year,
            bodyType: bodyType || '—',
            categories: categoriesFor(brand, model, year),
            district: district || 'Lisboa',
            municipality: municipality || district || 'Lisboa',
            status: 'PENDING_DOCS',
            driverId: null,
            driverName: null,
            createdAt: nowIso(),
            version: 0,
          })
          created++
        })
      const j = d.jobs.find((x) => x.id === job.id)!
      j.status = 'DONE'
      j.result = { created, errors }
      audit(user.name, 'vehicle.import', `job/${job.id}`, null, j.result)
      persist()
    }, 1200)
    return new Accepted({ jobId: job.id })
  }),

  route.get('/jobs/:id', ({ params }) => find(getDb().jobs, params.id, 'Job')),

  route.get('/drivers', ({ user }) => {
    requireRoles(user, 'FLEET_MANAGER', 'PLATFORM_ADMIN', 'PLATFORM_OPS')
    const d = getDb()
    return d.users
      .filter((u) => u.roles.includes('FLEET_DRIVER') && (isPlatform(user) || u.orgId === user.orgId))
      .map((u) => ({ ...u, vehicle: d.vehicles.find((v) => v.driverId === u.id) ?? null }))
  }),

  /**
   * Cadastro direto pelo gestor: NIF, nome, contacto, matrícula e, com carro próprio, o valor por mês. O NIF é a
   * chave: quem já tem conta (noutra frota ou como independente) não é cadastrado de novo, recebe um convite.
   */
  /** A frota escreve o NIF e fica logo a saber se a pessoa já tem conta: só o nome, nada de contactos. */
  route.get('/drivers/lookup', ({ user, url }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const found = accountByNif(user, String(url.searchParams.get('nif') ?? ''))
    if (!found) return null
    return found.kind === 'BLOCKED' ? { kind: found.kind, name: found.user.name, reason: found.reason } : { kind: found.kind, name: found.user.name }
  }),

  route.post('/drivers', ({ user, body }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const d = getDb()
    const found = accountByNif(user, String(body.nif ?? ''))
    if (found) {
      if (found.kind === 'BLOCKED') throw badRequest('Verifique os dados do motorista.', { nif: found.reason })
      const { kind, user: existing } = found
      const fleetName = org(user.orgId).name
      const inv: FleetInvite = {
        id: newId(),
        kind,
        userId: existing.id,
        userName: existing.name,
        fleetOrgId: user.orgId,
        fleetName,
        fromOrgName: kind === 'TRANSFER' ? org(existing.orgId).name : null,
        status: 'PENDING',
        createdAt: nowIso(),
        answeredAt: null,
      }
      d.fleetInvites.push(inv)
      notify(
        [existing.id],
        kind === 'TRANSFER' ? 'Convite para mudar de frota' : 'Convite de uma frota',
        kind === 'TRANSFER'
          ? `${fleetName} convida-o a mudar para a frota dela. Responda na app.`
          : `${fleetName} quer trabalhar consigo: pode convidá-lo para campanhas, e nessas é a frota que recebe. Responda na app.`,
        '/driver',
      )
      audit(user.name, `fleet_invite.${kind.toLowerCase()}`, `user/${existing.id}`, null, { fleet: fleetName })
      return { invited: kind, name: existing.name }
    }
    const { fields, vehicle } = checkDriver(user, body, null, true)
    const driver: User = { id: newId(), orgId: user.orgId, ...fields, roles: ['FLEET_DRIVER'], status: 'ACTIVE', createdAt: nowIso() }
    d.users.push(driver)
    if (vehicle) setVehicleDriver(vehicle, driver)
    audit(user.name, 'driver.create', `user/${driver.id}`, null, { name: driver.name, plate: vehicle?.plate ?? null, ownCar: !!driver.ownCar })
    return { ...driver, vehicle: vehicle ?? null }
  }),

  /**
   * Vários motoristas de uma vez, por CSV: NIF; nome; e-mail; telefone; matrícula; senha; carro próprio (sim/não).
   * Cada linha passa pelas mesmas regras do cadastro; as que têm problemas ficam de fora, com o motivo.
   */
  route.post('/drivers/import', ({ user, body }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const d = getDb()
    const lines = String(body?.csv ?? '')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    const errors: string[] = []
    let created = 0
    lines.forEach((line, i) => {
      const cols = line.split(/[;,]/).map((c) => c.trim().replace(/^"|"$/g, ''))
      if (i === 0 && /nif/i.test(cols[0])) return
      const [nif, name, email, phone, plateRaw, password, own] = cols
      const n = `Linha ${i + 1}`
      const plate = (plateRaw ?? '').toUpperCase()
      const vehicle = plate ? d.vehicles.find((v) => v.plate === plate && v.ownerOrgId === user.orgId) : null
      if (plate && !vehicle) return errors.push(`${n}: a matrícula ${plate} não está na frota.`)
      const found = accountByNif(user, nif ?? '')
      if (found) return errors.push(`${n}: ${found.user.name} já tem conta na Via Media. Use Cadastrar com o NIF para enviar o convite.`)
      try {
        const { fields } = checkDriver(
          user,
          {
            nif,
            name,
            email,
            phone: phone && !phone.startsWith('+') ? `+351 ${phone}` : phone,
            vehicleId: vehicle?.id ?? null,
            ownCar: /^(sim|s|x|1|yes)$/i.test(own ?? ''),
            password,
          },
          null,
          true,
        )
        const driver: User = { id: newId(), orgId: user.orgId, ...fields, roles: ['FLEET_DRIVER'], status: 'ACTIVE', createdAt: nowIso() }
        d.users.push(driver)
        if (vehicle) setVehicleDriver(vehicle, driver)
        created++
      } catch (e) {
        const p = e as { errors?: Record<string, string>; message?: string }
        errors.push(`${n}: ${p.errors ? Object.values(p.errors).join(' ') : p.message}`)
      }
    })
    if (created) audit(user.name, 'driver.import', `org/${user.orgId}`, null, { created, errors: errors.length })
    persist()
    return { created, errors }
  }),

  /** A frota corrige os dados do motorista e troca a matrícula atribuída. */
  route.put('/drivers/:id', ({ user, params, body }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const d = getDb()
    const driver = find(d.users, params.id, 'Motorista')
    if (driver.orgId !== user.orgId || !driver.roles.includes('FLEET_DRIVER')) throw forbidden()
    const { fields, vehicle } = checkDriver(user, body, driver, false)
    Object.assign(driver, fields)
    if (!driver.ownCar) Object.assign(driver, { monthlyAmount: null })
    const current = d.vehicles.find((v) => v.driverId === driver.id) ?? null
    if (vehicle?.id !== current?.id) {
      if (current) setVehicleDriver(current, null)
      if (vehicle) setVehicleDriver(vehicle, driver)
    } else if (vehicle) setVehicleDriver(vehicle, driver)
    for (const v of d.vehicles) if (v.driverId === driver.id) v.driverName = driver.name
    for (const cv of d.cvs) if (cv.driverId === driver.id) cv.driverName = driver.name
    audit(user.name, 'driver.update', `user/${driver.id}`, null, { name: driver.name, plate: vehicle?.plate ?? null, ownCar: !!driver.ownCar })
    return { ...driver, vehicle: vehicle ?? null }
  }),

  /** Motorista com carro próprio: quem confere o IBAN e o comprovativo é a frota, porque é ela que lhe paga. */
  route.post('/drivers/:id/iban-decision', ({ user, params, body }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const driver = find(getDb().users, params.id, 'Motorista')
    if (driver.orgId !== user.orgId) throw forbidden()
    if (driver.ibanStatus !== 'PENDING') throw conflict('Este IBAN já foi analisado.')
    const note = String(body.note ?? '').trim()
    if (!body.approve && !note) throw badRequest('Indique o motivo da recusa.')
    driver.ibanStatus = body.approve ? 'VALIDATED' : 'REJECTED'
    driver.ibanNote = note || undefined
    notify(
      [driver.id],
      body.approve ? 'IBAN validado pela frota' : 'IBAN recusado pela frota',
      body.approve ? 'A frota confirmou o IBAN para os seus repasses.' : note,
      '/driver/profile',
    )
    audit(user.name, 'driver.iban_decision', `user/${driver.id}`, { ibanStatus: 'PENDING' }, { ibanStatus: driver.ibanStatus, note })
    return { ...driver, vehicle: getDb().vehicles.find((v) => v.driverId === driver.id) ?? null }
  }),

  /** Repasses aos motoristas: por campanha e por mês, com o valor que a frota indicou em cada campanha. */
  route.get('/fleet/driver-payments', ({ user }) => {
    requireRoles(user, 'FLEET_MANAGER')
    return driverPayments(user.orgId)
  }),

  /** As campanhas em que a frota paga aos motoristas (carro próprio ou independentes associados). */
  route.get('/fleet/repasses', ({ user }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const d = getDb()
    const items = driverPayments(user.orgId)
    const ids = [...new Set([...repasseDrivers(user.orgId).map((x) => x.campaignId), ...items.map((x) => x.campaignId)])]
    const rows: RepasseCampaign[] = ids.map((id) => {
      const c = d.campaigns.find((x) => x.id === id)!
      const mine = items.filter((x) => x.campaignId === id)
      return {
        campaignId: id,
        campaignTitle: repasseTitle(c),
        startsOn: c.startsOn,
        endsOn: c.endsOn,
        rate: d.driverPayoutRates[rateKey(user.orgId, id)] ?? null,
        drivers: [...new Set(repasseDrivers(user.orgId, id).map((x) => x.name))],
        months: mine.length,
        paid: mine.filter((x) => x.paidAt).length,
        toPay: Math.round(mine.filter((x) => !x.paidAt).reduce((s, x) => s + (x.amount ?? 0), 0) * 100) / 100,
        paidTotal: Math.round(mine.filter((x) => x.paidAt).reduce((s, x) => s + (x.amount ?? 0), 0) * 100) / 100,
        done: repasseDone(c, mine),
      }
    })
    return rows.sort((a, b) => b.startsOn.localeCompare(a.startsOn))
  }),

  /** O independente associado vê o que cada frota lhe paga nas campanhas em que entrou por ela. */
  route.get('/me/fleet-repasses', ({ user }) => {
    requireRoles(user, 'INDEPENDENT_DRIVER')
    const d = getDb()
    const fleets = [...new Set(d.fleetLinks.filter((l) => l.userId === user.id).map((l) => l.fleetOrgId))]
    return fleets.flatMap((fleetOrgId): FleetRepasse[] =>
      repasseDrivers(fleetOrgId)
        .filter((x) => x.id === user.id)
        .map((x) => {
          const c = d.campaigns.find((k) => k.id === x.campaignId)!
          const items = driverPayments(fleetOrgId).filter((p) => p.driverId === user.id && p.campaignId === c.id)
          return {
            campaignId: c.id,
            campaignTitle: repasseTitle(c),
            fleetOrgId,
            fleetName: org(fleetOrgId).name,
            plate: x.plate,
            rate: d.driverPayoutRates[rateKey(fleetOrgId, c.id)] ?? null,
            items,
            done: repasseDone(c, items),
          }
        }),
    )
  }),

  /** Independentes que trabalham também com a frota, e os convites que a frota enviou a quem já tinha conta. */
  route.get('/fleet/connections', ({ user }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const d = getDb()
    const links = d.fleetLinks
      .filter((l) => l.fleetOrgId === user.orgId)
      .map((l) => {
        const u = d.users.find((x) => x.id === l.userId)
        return {
          userId: l.userId,
          name: u?.name ?? '—',
          email: u?.email ?? '',
          plate: d.vehicles.find((v) => v.ownerOrgId === l.independentOrgId)?.plate ?? null,
          since: l.since,
        }
      })
    return { links, invites: d.fleetInvites.filter((i) => i.fleetOrgId === user.orgId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }
  }),

  route.get('/fleet/campaign-invites', ({ user, url }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const campaignId = url.searchParams.get('campaignId')
    return getDb().campaignInvites.filter((i) => i.fleetOrgId === user.orgId && (!campaignId || i.campaignId === campaignId))
  }),

  /** Uma campanha: o valor do repasse (igual para todos), quem a frota paga nela e os meses de cada um. */
  route.get('/fleet/campaigns/:id/driver-payouts', ({ user, params }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const d = getDb()
    const c = find(d.campaigns, params.id, 'Campanha')
    if (!d.cvs.some((cv) => cv.campaignId === c.id && cv.orgId === user.orgId) && !d.offers.some((o) => o.campaignId === c.id && o.orgId === user.orgId))
      throw forbidden()
    return {
      campaignId: c.id,
      campaignTitle: repasseTitle(c),
      startsOn: c.startsOn,
      endsOn: c.endsOn,
      rate: d.driverPayoutRates[rateKey(user.orgId, c.id)] ?? null,
      drivers: repasseDrivers(user.orgId, c.id).map((x) => ({ id: x.id, name: x.name, kind: x.kind, plate: x.plate, status: x.status })),
      items: driverPayments(user.orgId).filter((x) => x.campaignId === c.id),
      done: repasseDone(
        c,
        driverPayments(user.orgId).filter((x) => x.campaignId === c.id),
      ),
    }
  }),

  /** O valor do repasse é um só por campanha e vale para todos os motoristas; os meses já pagos não mudam. */
  route.put('/fleet/campaigns/:id/driver-payouts/rate', ({ user, params, body }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const d = getDb()
    if (!d.cvs.some((cv) => cv.campaignId === params.id && cv.orgId === user.orgId)) throw forbidden()
    const amount = Math.round(Number(body.amount) * 100) / 100
    if (!(amount > 0)) throw badRequest('Indique um valor maior que zero.', { amount: 'Valor maior que zero.' })
    const key = rateKey(user.orgId, params.id)
    const before = d.driverPayoutRates[key] ?? null
    d.driverPayoutRates[key] = amount
    audit(user.name, 'driver_payment.rate', `campaign/${params.id}`, { rate: before }, { rate: amount })
    return { rate: amount }
  }),

  /** Vários repasses pagos de uma vez (selecionar tudo). Também ficam bloqueados. */
  route.post('/fleet/driver-payments/batch', ({ user, body }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const d = getDb()
    const keys: string[] = Array.isArray(body.keys) ? [...new Set(body.keys.map(String) as string[])] : []
    if (!keys.length) throw badRequest('Selecione pelo menos um repasse.')
    const all = driverPayments(user.orgId)
    const items = keys.map((k) => {
      const it = all.find((x) => x.key === k)
      if (!it) throw forbidden()
      if (!it.paidAt && it.amount == null) throw conflict('Indique primeiro o valor do repasse nesta campanha.')
      return it
    })
    const now = nowIso()
    const fresh = items.filter((it) => !it.paidAt)
    for (const it of fresh) {
      d.driverPaymentsPaid[it.key] = now
      ;(d.driverPaymentAmounts ??= {})[it.key] = it.amount!
    }
    audit(user.name, 'driver_payment.batch', `organization/${user.orgId}`, null, { keys: fresh.map((x) => x.key), count: fresh.length })
    return { count: fresh.length }
  }),

  route.post('/fleet/driver-payments/:key', ({ user, params, body }) => {
    requireRoles(user, 'FLEET_MANAGER')
    const d = getDb()
    const item = driverPayments(user.orgId).find((x) => x.key === params.key)
    if (!item) throw forbidden()
    // Um repasse confirmado fica bloqueado: não se desmarca.
    if (item.paidAt) {
      if (!body.paid) throw conflict('Este repasse já foi confirmado como pago e não se pode desmarcar.')
      return item
    }
    if (!body.paid) return item
    if (item.amount == null) throw conflict('Indique primeiro o valor do repasse nesta campanha.')
    d.driverPaymentsPaid[item.key] = nowIso()
    // O valor pago fica guardado: mudar depois o valor da campanha ou o habitual já não o altera.
    ;(d.driverPaymentAmounts ??= {})[item.key] = item.amount
    audit(user.name, 'driver_payment.mark', `user/${item.driverId}`, null, { campaign: item.campaignTitle, month: item.month, paid: !!body.paid })
    return driverPayments(user.orgId).find((x) => x.key === params.key)
  }),

  // --- lista de veículos: modelos incluídos pela Via Media e pedidos de inclusão ----------------------
  /** Como na API (T-00.03): marcas e modelos por ordem alfabética, com as categorias de campanha de cada modelo. */
  route.get('/vehicle-catalog', () => catalogBrands(), { auth: false }),

  route.get('/vehicle-catalog/body-types', () => BODY_TYPES, { auth: false }),

  /** Administração da lista (T-08.06): data da última atualização e modelos incluídos pela Via Media. */
  route.get('/admin/vehicle-catalog', () => {
    const d = getDb()
    return { updatedAt: d.catalogUpdatedAt, extra: d.catalogExtra }
  }),

  route.get('/vehicle-requests', ({ user }) => {
    const d = getDb()
    return [...(isPlatform(user) ? d.vehicleRequests : d.vehicleRequests.filter((r) => r.orgId === user.orgId))].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    )
  }),

  /** O carro não está na lista: a frota ou o motorista pedem a inclusão, e a administração é avisada. */
  route.post('/vehicle-requests', ({ user, body }) => {
    requireRoles(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER')
    const brand = String(body.brand ?? '').trim()
    const model = String(body.model ?? '').trim()
    const errors: Record<string, string> = {}
    if (brand.length < 2) errors.brand = 'Indique a marca.'
    if (!model) errors.model = 'Indique o modelo.'
    if (Object.keys(errors).length) throw badRequest('Verifique o pedido.', errors)
    const r: VehicleRequest = {
      id: newId(),
      orgId: user.orgId,
      orgName: org(user.orgId).name,
      requestedBy: user.name,
      brand,
      model,
      year: null,
      note: String(body.note ?? '').trim(),
      status: 'PENDING',
      categories: [],
      createdAt: nowIso(),
    }
    getDb().vehicleRequests.push(r)
    notify(platformUsers('PLATFORM_ADMIN'), 'Carro fora da lista', `${r.orgName} pediu a inclusão de um ${brand} ${model}.`, '/admin/vehicles')
    audit(user.name, 'vehicle_request.create', `vehicle_request/${r.id}`, null, { brand, model })
    return r
  }),

  route.get('/fleets/:id/invitations', ({ user, params }) => {
    requireRoles(user, 'FLEET_MANAGER')
    if (params.id !== user.orgId) throw forbidden()
    const d = getDb()
    for (const i of d.invitations) if (i.status === 'PENDING' && Date.parse(i.expiresAt) < nowMs()) i.status = 'EXPIRED'
    return d.invitations.filter((i) => i.fleetOrgId === user.orgId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }),

  route.post('/fleets/:id/invitations', ({ user, params, body }) => {
    requireRoles(user, 'FLEET_MANAGER')
    if (params.id !== user.orgId) throw forbidden()
    // Sem e-mail, a frota copia o link e envia como preferir, por exemplo por WhatsApp.
    const contact = String(body.contact ?? '').trim()
    if (contact && !/^\S+@\S+\.\S+$/.test(contact)) throw badRequest('Indique um e-mail válido.', { contact: 'E-mail inválido.' })
    const token = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('')
    const inv = {
      id: newId(),
      fleetOrgId: user.orgId,
      contact,
      link: `${location.origin}/convite/${token}`,
      expiresAt: new Date(nowMs() + 72 * 3_600_000).toISOString(),
      status: 'PENDING' as const,
      createdAt: nowIso(),
    }
    getDb().invitations.push(inv)
    audit(user.name, 'invitation.create', `invitation/${inv.id}`, null, { contact, expiresAt: inv.expiresAt })
    return inv
  }),

  // --- documentos: URL pré-assinada → upload direto ao storage → verificação assíncrona -----------
  route.get('/documents', ({ user, url }) => {
    const d = getDb()
    const ownerId = url.searchParams.get('ownerId')
    let docs = d.documents.filter((x) => !('pendingUpload' in x))
    if (!isPlatform(user)) {
      const vehicleIds = new Set(hasRole(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER') ? visibleVehicles(user).map((v) => v.id) : [])
      docs = docs.filter(
        (x) =>
          (x.ownerType === 'VEHICLE' && vehicleIds.has(x.ownerId)) ||
          x.ownerId === user.id ||
          (hasRole(user, 'FLEET_MANAGER', 'AGENCY_ADMIN') && x.orgId === user.orgId),
      )
    }
    if (ownerId) docs = docs.filter((x) => x.ownerId === ownerId)
    return [...docs].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
  }),

  route.post('/documents/upload-url', ({ user, body }) => {
    const d = getDb()
    const { ownerType, ownerId, kind, fileName, backFileName } = body
    let ownerLabel: string
    if (ownerType === 'VEHICLE') {
      if (hasRole(user, 'FLEET_DRIVER')) throw forbidden('Os documentos da viatura são enviados pela frota.')
      const v = visibleVehicles(user).find((x) => x.id === ownerId)
      if (!v) throw forbidden()
      ownerLabel = v.plate
      if (!VEHICLE_DOCS.includes(kind)) throw badRequest('Tipo de documento inválido para veículo.')
    } else if (ownerType === 'ORGANIZATION') {
      requireRoles(user, 'FLEET_MANAGER', 'AGENCY_ADMIN')
      if (ownerId !== user.orgId) throw forbidden()
      if (!COMPANY_DOCS.includes(kind)) throw badRequest('Tipo de documento inválido para a empresa.')
      ownerLabel = find(d.orgs, ownerId, 'Empresa').name
    } else {
      const target = find(d.users, ownerId, 'Utilizador')
      if (target.id !== user.id && !(hasRole(user, 'FLEET_MANAGER') && target.orgId === user.orgId)) throw forbidden()
      if (target.roles.includes('FLEET_DRIVER')) throw badRequest('O motorista de frota não precisa de enviar documentos: quem responde é a frota.')
      ownerLabel = target.name
      if (kind !== 'CARTAO_CIDADAO') throw badRequest('Tipo de documento inválido para motorista.')
    }
    if (![fileName, ...(TWO_SIDED.includes(kind) ? [backFileName] : [])].every((f) => /\.(pdf|jpe?g|png|heic|heif)$/i.test(f ?? '')))
      throw badRequest(TWO_SIDED.includes(kind) ? 'Anexe a frente e o verso (PDF, JPG, PNG ou HEIC).' : 'Formatos aceites: PDF, JPG, PNG ou HEIC.')
    const id = newId()
    d.documents.push({
      id,
      ownerType,
      ownerId,
      ownerLabel,
      orgId:
        ownerType === 'VEHICLE' ? d.vehicles.find((v) => v.id === ownerId)!.ownerOrgId : ownerType === 'ORGANIZATION' ? ownerId : find(d.users, ownerId).orgId,
      kind,
      fileName,
      fileId: uploadIdFor(fileName),
      ...(TWO_SIDED.includes(kind) ? { backFileName, backFileId: uploadIdFor(backFileName) } : {}),
      status: 'UPLOADED',
      check: null,
      uploadedAt: nowIso(),
      // Ainda sem ficheiro: só fica visível depois do PUT ao storage.
      ...({ pendingUpload: true } as object),
    } as PlatformDocument)
    return {
      documentId: id,
      uploadUrl: `/mock-s3/documents/${id}?X-Amz-Expires=300&X-Amz-Signature=${id.slice(-12)}`,
      expiresAt: new Date(nowMs() + 300_000).toISOString(),
    }
  }),

  // --- inventário potencial: só agregados, nunca matrículas -----------------------------------------
  route.get('/inventory', ({ user, url }) => {
    if (!hasRole(user, 'AGENCY_ADMIN', 'AGENCY_USER', 'PLATFORM_ADMIN', 'PLATFORM_OPS')) throw forbidden()
    const d = getDb()
    const district = url.searchParams.get('district')
    const category = url.searchParams.get('category')
    const key = (r: Omit<InventoryRow, 'count'>) => `${r.district}|${r.municipality}|${r.category}`
    const map = new Map<string, InventoryRow>()
    for (const r of d.inventoryBase) map.set(key(r), { ...r })
    // Um carro conta em cada categoria que faz. Contas por validar ainda não entram na rede.
    for (const v of d.vehicles.filter((x) => x.status === 'ACTIVE' && org(x.ownerOrgId).approval === 'APPROVED'))
      for (const category of v.categories) {
        const k = key({ district: v.district, municipality: v.municipality, category })
        const row = map.get(k) ?? { district: v.district, municipality: v.municipality, category, count: 0 }
        row.count++
        map.set(k, row)
      }
    return [...map.values()].filter((r) => (!district || r.district === district) && (!category || r.category === category) && r.count > 0)
  }),

  /** Km feitos por participação, agregados pela zona de origem do veículo. */
  route.get('/inventory/km-average', ({ user }) => {
    if (!hasRole(user, 'AGENCY_ADMIN', 'AGENCY_USER', 'PLATFORM_ADMIN', 'PLATFORM_OPS')) throw forbidden()
    const d = getDb()
    const map = new Map<string, InventoryKmRow>()
    for (const cv of d.cvs) {
      const km = Object.values(cv.dailyKm).reduce((s, k) => s + k, 0)
      const v = d.vehicles.find((x) => x.id === cv.vehicleId)
      if (!km || !v) continue
      const key = `${v.district}|${v.municipality}|${cv.category}`
      const row = map.get(key) ?? { district: v.district, municipality: v.municipality, category: cv.category, km: 0, participations: 0 }
      row.km += km
      row.participations++
      map.set(key, row)
    }
    return [...map.values()]
  }),
]

/** Storage simulado (S3/MinIO): o ficheiro vai direto para cá, sem passar pela API, e dispara DocumentUploaded. */
export const storageHandlers = [
  http.put('/mock-s3/documents/:id', ({ params }) => {
    const doc = getDb().documents.find((x) => x.id === params.id) as (PlatformDocument & { pendingUpload?: boolean }) | undefined
    if (!doc) return new HttpResponse(null, { status: 403 })
    delete doc.pendingUpload
    doc.uploadedAt = nowIso()
    persist()
    verifyDocument(doc.id)
    return new HttpResponse(null, { status: 200, headers: { ETag: `"${doc.id.slice(-8)}"` } })
  }),
]

/** Dados do motorista de frota: com carro próprio, a frota indica quanto lhe paga por mês. */
/**
 * O NIF é a chave: quem já tem conta (motorista de outra frota ou independente) recebe um convite em vez de um
 * cadastro novo. `BLOCKED` quando não há convite possível (já está na frota, já associado, convite à espera).
 */
function accountByNif(user: User, raw: string): { kind: 'TRANSFER' | 'LINK'; user: User } | { kind: 'BLOCKED'; user: User; reason: string } | null {
  const d = getDb()
  const nif = raw.replace(/\D/g, '')
  if (!isValidNif(nif)) return null
  const existing = d.users.find((u) => u.nif === nif || (u.roles.includes('INDEPENDENT_DRIVER') && org(u.orgId).nif === nif))
  if (!existing) return null
  const blocked = (reason: string) => ({ kind: 'BLOCKED' as const, user: existing, reason })
  if (existing.orgId === user.orgId) return blocked('Este motorista já está na sua frota.')
  const kind = existing.roles.includes('FLEET_DRIVER') ? 'TRANSFER' : existing.roles.includes('INDEPENDENT_DRIVER') ? 'LINK' : null
  if (!kind) return blocked('Este NIF pertence a outra conta na Via Media.')
  if (kind === 'LINK' && d.fleetLinks.some((l) => l.fleetOrgId === user.orgId && l.userId === existing.id))
    return blocked('Este motorista independente já trabalha com a sua frota.')
  if (d.fleetInvites.some((i) => i.userId === existing.id && i.fleetOrgId === user.orgId && i.status === 'PENDING'))
    return blocked('Já lhe enviou um convite: está à espera da resposta.')
  return { kind, user: existing }
}

function checkDriver(user: User, body: Record<string, unknown>, own: User | null, nifRequired: boolean) {
  const d = getDb()
  const nif = String(body.nif ?? '').replace(/\D/g, '')
  const name = String(body.name ?? '').trim()
  const email = String(body.email ?? '').trim()
  const phone = String(body.phone ?? '').trim()
  const ownCar = !!body.ownCar
  const errors: Record<string, string> = {}
  if (nif ? !isValidNif(nif) : nifRequired) errors.nif = nif ? 'NIF inválido.' : 'Indique o NIF: é a chave do motorista.'
  else if (nif && d.users.some((u) => u.id !== own?.id && u.nif === nif)) errors.nif = 'Já existe uma conta com este NIF.'
  if (name.length < 2) errors.name = 'Indique o nome.'
  if (!isEmail(email)) errors.email = 'E-mail inválido.'
  else if (d.users.some((u) => u.id !== own?.id && u.email.toLowerCase() === email.toLowerCase())) errors.email = 'Já existe uma conta com este e-mail.'
  if (phoneProblem(phone)) errors.phone = phoneProblem(phone)
  const vehicle = body.vehicleId ? d.vehicles.find((v) => v.id === body.vehicleId && v.ownerOrgId === user.orgId) : null
  if (body.vehicleId && !vehicle) errors.vehicleId = 'Matrícula não encontrada na frota.'
  // A frota define a senha no cadastro (reunião de 24/11); depois, só a troca se escrever uma nova.
  const password = String(body.password ?? '')
  if (password || !own) {
    if (!password) errors.password = 'Defina a senha do motorista.'
    else if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) errors.password = 'Pelo menos 10 caracteres, com letras e números.'
  }
  if (Object.keys(errors).length) throw badRequest('Verifique os dados do motorista.', errors)
  return { fields: { ...(nif ? { nif } : {}), name, email, phone, ownCar, ...(password ? { demoPassword: password } : {}) }, vehicle }
}

/** O motorista com carro próprio envia o IBAN com comprovativo; quem valida é a frota. */
export function requestDriverIban(driver: User, ibanRaw: string, proofName: string) {
  const iban = compactIban(ibanRaw)
  const errors: Record<string, string> = {}
  if (!isValidIban(iban)) errors.iban = 'IBAN inválido.'
  if (!proofName) errors.proofName = 'Anexe o comprovativo bancário.'
  if (Object.keys(errors).length) throw badRequest('Verifique o IBAN e o comprovativo.', errors)
  Object.assign(driver, { iban, ibanProofName: proofName, ibanStatus: 'PENDING', ibanNote: undefined })
  notify(
    usersOfOrg(driver.orgId, ['FLEET_MANAGER']),
    'IBAN para validar',
    `${driver.name} trabalha com carro próprio e enviou o IBAN com comprovativo.`,
    '/fleet/drivers',
  )
}

const monthKey = (t: number) => new Date(t).toISOString().slice(0, 7)

const rateKey = (fleetOrgId: string, campaignId: string) => `${fleetOrgId}:${campaignId}`

/**
 * Um repasse por mês de campanha em que o carro do motorista esteve instalado, até ao mês corrente. O valor é o que a
 * frota indicou na campanha (igual para todos); um mês já pago guarda o valor com que foi pago.
 */
export function driverPayments(fleetOrgId: string): DriverPayment[] {
  const d = getDb()
  const list: DriverPayment[] = []
  for (const cv of d.cvs.filter(
    (x) => x.orgId === fleetOrgId && x.installedAt && ['INSTALLED', 'ACTIVE', 'REMOVED', 'COMPLETED', 'INCIDENT'].includes(x.status),
  )) {
    const payee = payeeOf(fleetOrgId, cv.driverId)
    if (!payee) continue
    const c = d.campaigns.find((x) => x.id === cv.campaignId)!
    const end = Math.min(Date.parse(c.endsOn), nowMs())
    for (let t = Date.parse(`${c.startsOn.slice(0, 7)}-01T00:00:00Z`); t <= end; t = Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() + 1, 1)) {
      const key = `${payee.user.id}:${c.id}:${monthKey(t)}`
      const amount = d.driverPaymentAmounts?.[key] ?? d.driverPayoutRates[rateKey(fleetOrgId, c.id)] ?? null
      list.push({
        key,
        driverId: payee.user.id,
        driverName: payee.user.name,
        campaignId: c.id,
        campaignTitle: repasseTitle(c),
        month: monthKey(t),
        amount,
        paidAt: d.driverPaymentsPaid[key] ?? null,
        issue: d.repasseIssues?.[key] ?? null,
      })
    }
  }
  return list.sort((a, b) => b.month.localeCompare(a.month) || a.driverName.localeCompare(b.driverName))
}

const repasseTitle = (c: { advertiserName: string; title: string }) => `${c.advertiserName.split(',')[0]} — ${c.title}`

/** Concluída: a campanha terminou e todos os meses de todos os motoristas estão pagos, sem problemas por resolver. */
const repasseDone = (c: { endsOn: string }, items: DriverPayment[]) =>
  items.length > 0 && items.every((x) => x.paidAt && !(x.issue && !x.issue.resolvedAt)) && Date.parse(c.endsOn) <= nowMs()

/** A frota paga ao motorista dela com carro próprio e ao independente associado que entrou pela frota. */
function payeeOf(fleetOrgId: string, userId: string | null): { user: User; kind: RepasseDriver['kind'] } | null {
  const d = getDb()
  const u = userId ? d.users.find((x) => x.id === userId) : undefined
  if (!u) return null
  if (u.orgId === fleetOrgId) return u.ownCar ? { user: u, kind: 'OWN_CAR' } : null
  return d.fleetLinks.some((l) => l.fleetOrgId === fleetOrgId && l.userId === u.id) ? { user: u, kind: 'INDEPENDENT' } : null
}

/** Quem a frota paga em cada campanha em que participa (reservado ou já instalado; não as vagas liberadas). */
function repasseDrivers(fleetOrgId: string, campaignId?: string): (RepasseDriver & { campaignId: string })[] {
  return getDb()
    .cvs.filter((cv) => cv.orgId === fleetOrgId && (!campaignId || cv.campaignId === campaignId) && !['RELEASED', 'NO_SHOW', 'WITHDRAWN'].includes(cv.status))
    .flatMap((cv) => {
      const p = payeeOf(fleetOrgId, cv.driverId)
      return p ? [{ id: p.user.id, name: p.user.name, kind: p.kind, plate: cv.plate, status: cv.status, campaignId: cv.campaignId }] : []
    })
}
