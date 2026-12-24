import type {
  Campaign,
  CampaignVehicleStatus,
  Category,
  DocumentKind,
  InventoryRow,
  Organization,
  PaymentBatch,
  PayoutRequest,
  Photo,
  PhotoAngle,
  PhotoKind,
  PlatformDocument,
  Receivable,
  Role,
  User,
  Vehicle,
} from '@/shared/api/types'
import { applicationAngles, DAMAGE_POLICY, zoneLabel } from '@/shared/lib/format'
import { categoriesFor } from '@/shared/lib/vehicleCatalog'
import { SCHEMA, uuidv7, type CvRow, type Db } from './db'
import { makeNif, makePtIban } from './domain/fiscal'
import { MUNICIPALITY_CENTERS } from './domain/geo'
import { installmentAmount, installmentDates, installmentPeriod, vatOf } from './domain/payout'
import { DEFAULT_PRICING_RULES, quote } from './domain/pricing'
import { applyPlan, DEFAULT_PLANS, planChargesFor } from './domain/plans'
import { UBER_LIST_DATE } from '@/shared/lib/vehicleCatalog'
import { zoneOf } from './domain/reservation'
import { carPhoto } from '@/shared/lib/carArt'

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** Gerador determinístico para os dados de demonstração. */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

export const PERSONA_IDS = {
  // Pela ordem da hierarquia: quem contrata, quem gere, quem paga, e quem conduz.
  brand: 'persona-brand',
  agency: 'persona-agency',
  admin: 'persona-admin',
  fleet: 'persona-fleet',
  fleetDriver: 'persona-fleet-driver',
  // A independente: entra sozinha nas campanhas e, associada à frota, também pela frota (repasse).
  independent: 'persona-independent',
  installer: 'persona-installer',
} as const

export function buildSeed(): Db {
  const T = Math.floor(Date.now() / HOUR) * HOUR
  const rand = rng(20261027)
  const at = (days: number, hours = 0) => new Date(T + days * DAY + hours * HOUR).toISOString()
  const day = (days: number) => at(days).slice(0, 10)
  const id = () => uuidv7(T - Math.floor(rand() * 400) * DAY)

  // --- organizações -----------------------------------------------------------------------------
  // Logótipos fictícios das marcas de demonstração: na plataforma, a agência carrega o da marca.
  const brandLogo = (name: string, color: string) => {
    const initials = name
      .split(/[ ,]/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase()
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${color}"/><text x="32" y="42" font-family="Arial,sans-serif" font-size="26" font-weight="700" text-anchor="middle" fill="#fff">${initials}</text></svg>`)}`
  }

  const mkOrg = (o: Partial<Organization> & Pick<Organization, 'type' | 'name'>, nif8: string, bban?: string): Organization => ({
    id: id(),
    nif: makeNif(nif8),
    iban: bban ? makePtIban(bban) : null,
    ibanProofName: bban
      ? `comprovativo_iban_${o.name
          .toLowerCase()
          .normalize('NFD')
          .replace(/[^a-z]/g, '')
          .slice(0, 14)}.pdf`
      : null,
    ibanRequest: null,
    email: `geral@${o.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[^a-z]/g, '')
      .slice(0, 14)}.pt`,
    address: 'Avenida da Liberdade 100',
    postalCode: '1250-146',
    district: 'Lisboa',
    municipality: 'Lisboa',
    managerName: '',
    managerEmail: '',
    managerPhone: '',
    approval: 'APPROVED',
    paymentModel: null,
    reputation: null,
    createdAt: at(-300),
    ...o,
  })

  // Um ator de cada tipo, cada um com um carro, e todos os cenários feitos só com eles:
  //   marca → agência; agência → frota, independente e Via Media; Via Media → frota e independente;
  //   frota → independente associado (repasse).
  const viaMedia = mkOrg({ type: 'PLATFORM', name: 'Via Media, Lda.' }, '51738421', '003300000045678912305')
  const agency = mkOrg(
    {
      type: 'AGENCY',
      name: 'Movimento Criativo, Lda.',
      servicePackage: 'WITH_PAYMENTS',
      address: 'Avenida da Liberdade 100',
      postalCode: '1250-146',
      installDefaults: {
        doesRemoval: true,
        removalConditions: 'Remoção na oficina, com marcação até 5 dias depois do fim da campanha.',
        claimDays: 7,
        damagePolicy: 'DO_NOT_APPLY',
      },
    },
    '51521877',
    '001000004532167890154',
  )
  // A agência da demonstração está no plano Completo: vê todas as funções.
  const plans = structuredClone(DEFAULT_PLANS)
  const agencyPlanDef = plans.find((p) => p.id === 'plan-completo')!
  applyPlan(agency, agencyPlanDef)
  const fresco = mkOrg(
    {
      type: 'ADVERTISER',
      name: 'Fresco Market, S.A.',
      agencyOrgId: agency.id,
      logoUrl: brandLogo('Fresco Market, S.A.', '#16a34a'),
      email: 'marketing@frescomarket.pt',
      managerEmail: 'marketing@frescomarket.pt',
      managerPhone: '+351 210000000',
    },
    '50340012',
  )
  const brands = { fresco }
  const fleetLx = mkOrg(
    { type: 'FLEET', name: 'Lisboa TVDE Frotas, Lda.', paymentModel: 'VIA_FLEET', reputation: 92, payoutTracking: true },
    '51655432',
    '003500010000876543219',
  )
  const marta = mkOrg(
    { type: 'INDEPENDENT', name: 'Marta Silva', paymentModel: 'DIRECT', reputation: 97, email: 'marta.silva@mail.pt', vatRegime: 'EXEMPT' },
    '23456789',
    '003600120098765432101',
  )
  // O instalador entra pela empresa de publicidade, que o cadastra pelo NIF.
  const installerCo = mkOrg(
    {
      type: 'INSTALLER_COMPANY',
      name: 'WrapPro Instalações, Lda.',
      address: 'Rua da Indústria 12',
      postalCode: '2670-345',
      municipality: 'Loures',
      installerFor: [agency.id],
    },
    '51322109',
  )
  // Frota nova à espera de validação, com IBAN e documentos para a administração conferir.
  const rotaSul = mkOrg(
    {
      type: 'FLEET',
      name: 'Rota Sul TVDE, Lda.',
      paymentModel: 'VIA_FLEET',
      reputation: null,
      approval: 'PENDING',
      address: 'Rua de Santo António 45',
      postalCode: '8000-283',
      district: 'Faro',
      municipality: 'Faro',
      ibanProofName: null,
      ibanRequest: { iban: makePtIban('001000007788990011223'), proofName: 'comprovativo_iban_rotasul.pdf', requestedAt: at(-1), status: 'PENDING' },
      createdAt: at(-2),
    },
    '51733309',
  )
  const orgs = [viaMedia, agency, fresco, fleetLx, marta, installerCo, rotaSul]

  // --- utilizadores -----------------------------------------------------------------------------
  const mkUser = (orgId: string, name: string, roles: Role[], userId?: string, email?: string): User => ({
    id: userId ?? id(),
    orgId,
    name,
    email: email ?? `${name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '.')}@exemplo.pt`,
    phone: `+351 9${Math.floor(10000000 + rand() * 89999999)}`,
    roles,
    status: 'ACTIVE',
    createdAt: at(-280),
  })
  const carolina = mkUser(fresco.id, 'Carolina Vaz', ['ADVERTISER_USER'], PERSONA_IDS.brand)
  const ana = mkUser(agency.id, 'Ana Ribeiro', ['AGENCY_ADMIN'], PERSONA_IDS.agency)
  const sofia = mkUser(viaMedia.id, 'Sofia Andrade', ['PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE'], PERSONA_IDS.admin)
  const ricardo = mkUser(fleetLx.id, 'Ricardo Matos', ['FLEET_MANAGER'], PERSONA_IDS.fleet)
  const bruno = mkUser(fleetLx.id, 'Bruno Costa', ['FLEET_DRIVER'], PERSONA_IDS.fleetDriver)
  const martaU = mkUser(marta.id, 'Marta Silva', ['INDEPENDENT_DRIVER'], PERSONA_IDS.independent, marta.email)
  const tiago = mkUser(installerCo.id, 'Tiago Lopes', ['INSTALLER'], PERSONA_IDS.installer)
  const ines = mkUser(rotaSul.id, 'Inês Moreira', ['FLEET_MANAGER'])
  ines.signedUp = true
  Object.assign(martaU, { nif: marta.nif })
  Object.assign(bruno, { nif: makeNif('24681357') })
  for (const [o, u] of [
    [agency, ana],
    [fleetLx, ricardo],
    [rotaSul, ines],
    [installerCo, tiago],
    [fresco, carolina],
  ] as const)
    Object.assign(o, { managerName: u.name, managerEmail: u.email, managerPhone: u.phone })
  const users = [carolina, ana, sofia, ricardo, bruno, martaU, tiago, ines]

  // --- veículos: um carro por ator ----------------------------------------------------------------
  const mkVehicle = (
    owner: Organization,
    plate: string,
    brand: string,
    model: string,
    year: number,
    bodyType: string,
    district: string,
    municipality: string,
    driver: User | null,
    status: Vehicle['status'] = 'ACTIVE',
  ): Vehicle => ({
    id: id(),
    ownerOrgId: owner.id,
    plate,
    brand,
    model,
    year,
    bodyType,
    categories: categoriesFor(brand, model),
    district,
    municipality,
    status,
    driverId: driver?.id ?? null,
    driverName: driver?.name ?? null,
    createdAt: at(-250),
    version: 1,
  })
  const V = {
    // Carro da frota, conduzido pelo Bruno (motorista da frota, sem carro próprio).
    fleet: mkVehicle(fleetLx, 'AA-12-BC', 'Toyota', 'Corolla Hybrid', 2021, 'Sedan', 'Lisboa', 'Lisboa', bruno),
    marta: mkVehicle(marta, 'MA-01-RT', 'Tesla', 'Model 3', 2022, 'Sedan', 'Lisboa', 'Lisboa', martaU),
    rotaSul: mkVehicle(rotaSul, 'RS-45-FA', 'Dacia', 'Jogger', 2023, 'Monovolume', 'Faro', 'Faro', null, 'PENDING_DOCS'),
  }
  const vehicles = Object.values(V)

  // --- documentos -------------------------------------------------------------------------------
  const documents: PlatformDocument[] = []
  const doc = (
    ownerType: PlatformDocument['ownerType'],
    ownerId: string,
    ownerLabel: string,
    orgId: string,
    kind: DocumentKind,
    status: PlatformDocument['status'],
    when = -200,
  ) =>
    documents.push({
      id: id(),
      ownerType,
      ownerId,
      ownerLabel,
      orgId,
      kind,
      fileName: `${kind.toLowerCase()}_${ownerLabel.replace(/\W+/g, '').toLowerCase()}${kind === 'CERTIFICADO_MATRICULA' || kind === 'CARTAO_CIDADAO' || kind === 'ID_GERENTE' ? '_frente' : ''}.pdf`,
      ...(kind === 'CERTIFICADO_MATRICULA' || kind === 'CARTAO_CIDADAO' || kind === 'ID_GERENTE'
        ? { backFileName: `${kind.toLowerCase()}_${ownerLabel.replace(/\W+/g, '').toLowerCase()}_verso.jpg` }
        : {}),
      status,
      check: null,
      uploadedAt: at(when),
    })
  for (const v of [V.fleet, V.marta]) doc('VEHICLE', v.id, v.plate, v.ownerOrgId, 'CERTIFICADO_MATRICULA', 'APPROVED')
  for (const u of [martaU]) doc('USER', u.id, u.name, u.orgId, 'CARTAO_CIDADAO', 'APPROVED')
  for (const o of [agency, fleetLx]) {
    doc('ORGANIZATION', o.id, o.name, o.id, 'CERTIDAO_PERMANENTE', 'APPROVED')
    doc('ORGANIZATION', o.id, o.name, o.id, 'ID_GERENTE', 'APPROVED')
  }
  // A frota nova: certidão já aprovada; a identificação do gerente e o certificado do carro esperam pela Via Media.
  doc('ORGANIZATION', rotaSul.id, rotaSul.name, rotaSul.id, 'CERTIDAO_PERMANENTE', 'APPROVED', -2)
  doc('ORGANIZATION', rotaSul.id, rotaSul.name, rotaSul.id, 'ID_GERENTE', 'MANUAL_REVIEW', -2)
  doc('VEHICLE', V.rotaSul.id, V.rotaSul.plate, rotaSul.id, 'CERTIFICADO_MATRICULA', 'MANUAL_REVIEW', -2)

  // --- campanhas --------------------------------------------------------------------------------
  const rules = DEFAULT_PRICING_RULES
  const campaigns: Campaign[] = []
  const mkCampaign = (
    c: Partial<Campaign> & Pick<Campaign, 'title' | 'advertiserName' | 'categories' | 'districts' | 'startsOn' | 'endsOn' | 'vehiclesRequired' | 'status'>,
  ): Campaign => {
    const q = quote(
      {
        monthlyAmount: c.monthlyAmount ?? 70,
        categories: c.categories,
        districts: c.districts,
        startsOn: c.startsOn,
        endsOn: c.endsOn,
        applicationTypes: c.applicationTypes ?? ['FRONT_DOORS', 'REAR_DOORS'],
        vinylSize: c.vinylSize ?? 'MEDIUM',
        vehiclesRequired: c.vehiclesRequired,
        planFeePerVehicle: agencyPlanDef.pricePerVehicle,
      },
      rules,
    )
    const zones = c.zones ?? c.districts.map((district) => ({ scope: 'DISTRICT' as const, district, municipality: null, vehicles: c.vehiclesRequired }))
    const started = ['ACTIVE', 'REMOVING', 'COMPLETED'].includes(c.status)
    const camp: Campaign = {
      id: id(),
      agencyOrgId: agency.id,
      agencyName: agency.name,
      advertiserOrgId: Object.values(brands).find((b) => b.name === c.advertiserName)?.id ?? null,
      logoUrl: brandLogo(c.advertiserName, c.brandColor ?? '#0876F3'),
      zones,
      removalConditions: agency.installDefaults!.removalConditions,
      claimDays: agency.installDefaults!.claimDays,
      paymentBy: 'VIA_MEDIA',
      audience: 'ALL',
      ...(c.status !== 'DRAFT' ? { planName: agencyPlanDef.name, planFeePerVehicle: agencyPlanDef.pricePerVehicle, noShowChecks: true } : {}),
      monthlyAmount: q.monthlyAmount,
      amountPerVehicle: q.amountPerVehicle,
      // Mensal, no dia do mês em que a campanha começou.
      paymentPlan: { kind: 'MONTHLY', day: Math.min(28, Number(c.startsOn.slice(8, 10))) },
      vehiclesConfirmed: 0,
      targetZone: zones.map(zoneLabel).join(', '),
      applicationTypes: ['FRONT_DOORS', 'REAR_DOORS'],
      vinylSize: 'MEDIUM',
      minDailyKm: null,
      installation: { date: c.startsOn, time: '09:00', location: 'WrapPro Oficina — Rua da Indústria 12, Loures' },
      removal: { date: c.endsOn, time: '09:00', location: 'WrapPro Oficina — Rua da Indústria 12, Loures' },
      removalByInstaller: true,
      conditions: 'O veículo deve circular com o vinil durante todo o período e manter a app com localização ativa.',
      installRules: [],
      damagePolicy: 'DO_NOT_APPLY',
      brandColor: '#0876F3',
      snapshot: null,
      quote: q,
      createdAt: at(-60),
      publishedAt: at(-55),
      filledAt: null,
      startedAt: started ? `${c.installation?.date ?? c.startsOn}T17:30:00.000Z` : null,
      completedAt: c.status === 'COMPLETED' ? `${c.removal?.date ?? c.endsOn}T18:00:00.000Z` : null,
      version: 3,
      ...c,
    }
    if (camp.status !== 'DRAFT')
      camp.snapshot = {
        version: 1,
        terms: {
          advertiser: camp.advertiserName,
          monthlyAmount: camp.monthlyAmount,
          amountPerVehicle: camp.amountPerVehicle,
          paymentPlan: camp.paymentPlan,
          period: [camp.startsOn, camp.endsOn],
          installation: camp.installation,
          removal: camp.removal,
          removalConditions: camp.removalConditions,
          claimDays: camp.claimDays,
          paymentBy: camp.paymentBy,
          conditions: camp.conditions,
          installRules: camp.installRules,
          damageRule: DAMAGE_POLICY[camp.damagePolicy].rule,
        },
        sha256: Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(rand() * 16)]).join(''),
        frozenAt: camp.publishedAt ?? at(-55),
      }
    campaigns.push(camp)
    return camp
  }

  const isoD = (t: number) => new Date(t).toISOString().slice(0, 10)

  // Quatro campanhas da Fresco Market, com dois carros (o da frota e o da Marta), sem sobreposição de datas:
  //  P. Primavera Fresca — paga pela agência; a Marta entrou sozinha. A frota e a Marta têm uma prestação a pagar; a Marta ainda envia a última.
  //  A. Frescos da Estação — paga pela agência; a Marta entrou pela frota (repasse); falta a última prestação da frota.
  //  B. Outono em Lisboa — paga pela Via Media; a frota e a Marta (sozinha) já enviaram o recibo da 1.ª prestação.
  //  C. Inverno Fresco — inscrições abertas, começa depois de B acabar.
  const C = {
    primavera: mkCampaign({
      title: 'Primavera Fresca',
      advertiserName: fresco.name,
      paymentBy: 'AGENCY',
      categories: ['STANDARD', 'GREEN'],
      districts: ['Lisboa'],
      startsOn: day(-235),
      endsOn: day(-150),
      installation: { date: day(-236), time: '09:00', location: 'WrapPro Oficina — Rua da Indústria 12, Loures' },
      removal: { date: day(-149), time: '09:00', location: 'WrapPro Oficina — Rua da Indústria 12, Loures' },
      vehiclesRequired: 2,
      vehiclesConfirmed: 2,
      status: 'COMPLETED',
      brandColor: '#65a30d',
      createdAt: at(-260),
      publishedAt: at(-258),
      filledAt: at(-250),
    }),
    verao: mkCampaign({
      title: 'Frescos da Estação',
      advertiserName: fresco.name,
      // A própria agência paga aos participantes (sem passar pela Via Media).
      paymentBy: 'AGENCY',
      categories: ['STANDARD', 'GREEN'],
      districts: ['Lisboa'],
      startsOn: day(-140),
      endsOn: day(-51),
      installation: { date: day(-141), time: '09:00', location: 'WrapPro Oficina — Rua da Indústria 12, Loures' },
      removal: { date: day(-50), time: '09:00', location: 'WrapPro Oficina — Rua da Indústria 12, Loures' },
      vehiclesRequired: 2,
      vehiclesConfirmed: 2,
      status: 'COMPLETED',
      brandColor: '#16a34a',
      createdAt: at(-160),
      publishedAt: at(-158),
      filledAt: at(-150),
    }),
    fresco: mkCampaign({
      title: 'Outono em Lisboa',
      advertiserName: fresco.name,
      categories: ['STANDARD', 'GREEN'],
      districts: ['Lisboa'],
      startsOn: day(-42),
      endsOn: day(49),
      installation: { date: day(-44), time: '09:00', location: 'WrapPro Oficina — Rua da Indústria 12, Loures' },
      removal: { date: day(50), time: '09:00', location: 'WrapPro Oficina — Rua da Indústria 12, Loures' },
      vehiclesRequired: 2,
      vehiclesConfirmed: 2,
      status: 'ACTIVE',
      brandColor: '#16a34a',
      createdAt: at(-70),
      publishedAt: at(-66),
      filledAt: at(-60),
    }),
    inverno: mkCampaign({
      title: 'Inverno Fresco',
      advertiserName: fresco.name,
      categories: ['STANDARD', 'GREEN'],
      districts: ['Lisboa'],
      startsOn: day(56),
      endsOn: day(116),
      installation: { date: day(54), time: '09:30', location: 'WrapPro Oficina — Rua da Indústria 12, Loures' },
      removal: { date: day(117), time: '09:30', location: 'WrapPro Oficina — Rua da Indústria 12, Loures' },
      vehiclesRequired: 2,
      status: 'OPEN',
      brandColor: '#0e7490',
      createdAt: at(-3),
      publishedAt: at(-2),
    }),
  }

  // --- ofertas e veículos em campanha ------------------------------------------------------------
  const offers: Db['offers'] = []
  const mkOffer = (camp: Campaign, o: Organization, n: number, status: Db['offers'][number]['status'], signer: User) => {
    const offer = {
      id: id(),
      campaignId: camp.id,
      orgId: o.id,
      orgName: o.name,
      vehiclesOffered: n,
      status,
      acceptance:
        status === 'PLEDGED'
          ? null
          : {
              snapshotSha256: camp.snapshot!.sha256,
              snapshotVersion: 1,
              ip: '85.243.12.' + Math.floor(rand() * 200),
              userAgent: 'ViaMedia/1.0 (Android 14)',
              acceptedAt: camp.publishedAt ?? at(-50),
              acceptedBy: signer.name,
            },
      createdAt: camp.publishedAt ?? at(-50),
    }
    offers.push(offer)
    return offer
  }

  const cvs: CvRow[] = []
  const photos: Photo[] = []
  const mkPhotos = (cv: CvRow, kind: PhotoKind, angles: PhotoAngle[], when: string, camp: Campaign, by: string, wrapped: boolean) => {
    for (const angle of angles)
      photos.push({
        id: id(),
        campaignVehicleId: cv.id,
        kind,
        angle,
        url: carPhoto({
          angle,
          plate: cv.plate,
          wrapColor: wrapped ? camp.brandColor : null,
          brandText: wrapped ? camp.advertiserName.split(/[ ,]/)[0] : null,
        }),
        sha256: Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(rand() * 16)]).join(''),
        capturedAt: when,
        receivedAt: new Date(Date.parse(when) + 4000).toISOString(),
        gps: { lat: 38.8309 + (rand() - 0.5) * 0.004, lng: -9.1685 + (rand() - 0.5) * 0.004, accuracy: 6 + Math.round(rand() * 10) },
        flagged: false,
        flagReasons: [],
        takenBy: by,
      })
  }

  const mkCv = (camp: Campaign, offer: Db['offers'][number], v: Vehicle, status: CampaignVehicleStatus, extra: Partial<CvRow> = {}): CvRow => {
    const installed = ['INSTALLED', 'ACTIVE', 'REMOVED', 'COMPLETED', 'INCIDENT'].includes(status)
    const answered = (d: number) => ({ sentAt: at(d), answeredAt: at(d, 1), answer: 'ACCEPTED' as const })
    const cv: CvRow = {
      id: id(),
      campaignId: camp.id,
      campaignTitle: camp.title,
      offerId: offer.id,
      orgId: offer.orgId,
      orgName: offer.orgName,
      vehicleId: v.id,
      plate: v.plate,
      category: v.categories.find((k) => camp.categories.includes(k)) ?? v.categories[0],
      zone: zoneLabel(zoneOf(v, camp) ?? { district: v.district, municipality: v.municipality }),
      vehicleLabel: `${v.brand} ${v.model}`,
      driverId: v.driverId,
      driverName: v.driverName ?? null,
      status,
      slot: { ...camp.installation },
      t48: installed ? answered(-1) : { sentAt: null, answeredAt: null, answer: null },
      t24: installed ? answered(-1) : { sentAt: null, answeredAt: null, answer: null },
      damages: [],
      installedAt: installed ? `${camp.installation.date}T10:30:00.000Z` : null,
      removedAt: null,
      claimDeadline: null,
      kmTotal: 0,
      substituteOf: null,
      statusChangedAt: at(-1),
      dailyKm: {},
      cityKm: {},
      lastPos: null,
      trackedUntil: null,
      ...extra,
    }
    if (installed) {
      const angles = applicationAngles(camp.applicationTypes)
      mkPhotos(cv, 'PRE_INSTALL', angles, `${camp.installation.date}T08:40:00.000Z`, camp, tiago.name, false)
      mkPhotos(cv, 'POST_INSTALL', angles, `${camp.installation.date}T10:30:00.000Z`, camp, tiago.name, true)
    }
    cvs.push(cv)
    return cv
  }

  /** Quilometragem diária e por concelho para veículos que já circularam com a campanha. */
  const track = (cv: CvRow, fromDay: string, toDay: string, base: number, homeCity: string) => {
    const home = MUNICIPALITY_CENTERS.find((m) => m.city === homeCity) ?? MUNICIPALITY_CENTERS[0]
    const near = MUNICIPALITY_CENTERS.filter((m) => m.district === home.district || (home.district === 'Lisboa' && m.district === 'Setúbal'))
    for (let t = Date.parse(fromDay); t <= Date.parse(toDay); t += DAY) {
      const km = Math.round(base * (0.6 + rand() * 0.8) * 10) / 10
      cv.dailyKm[isoD(t)] = km
      const split = [home.city, near[Math.floor(rand() * near.length)].city, 'Lisboa']
      split.forEach((c, i) => (cv.cityKm[c] = Math.round(((cv.cityKm[c] ?? 0) + km * [0.5, 0.3, 0.2][i]) * 10) / 10))
    }
    cv.trackedUntil = toDay
    cv.lastPos = { lat: home.lat + (rand() - 0.5) * 0.05, lng: home.lng + (rand() - 0.5) * 0.05, at: at(0, -1) }
  }

  // Em cada campanha entram os dois carros. A Marta entra sozinha (recebe direto) ou pela frota (a frota recebe
  // pelo carro dela e paga-lhe por mês): nas Frescos da Estação é a frota que inscreve o carro dela.
  const enter = (camp: Campaign, status: CampaignVehicleStatus, martaByFleet: boolean, extra: Partial<CvRow> = {}) => {
    const oFleet = mkOffer(camp, fleetLx, martaByFleet ? 2 : 1, 'VEHICLES_ASSIGNED', ricardo)
    const oMarta = martaByFleet ? oFleet : mkOffer(camp, marta, 1, 'VEHICLES_ASSIGNED', martaU)
    return {
      fleet: mkCv(camp, oFleet, V.fleet, status, extra),
      marta: mkCv(camp, oMarta, V.marta, status, extra),
    }
  }
  const P = enter(C.primavera, 'COMPLETED', false, { removedAt: at(-149), claimDeadline: at(-142) })
  const A = enter(C.verao, 'COMPLETED', true, { removedAt: at(-50), claimDeadline: at(-43) })
  const B = enter(C.fresco, 'ACTIVE', false)
  track(P.fleet, C.primavera.startsOn, C.primavera.endsOn, 135, 'Lisboa')
  track(P.marta, C.primavera.startsOn, C.primavera.endsOn, 90, 'Lisboa')
  track(A.fleet, C.verao.startsOn, C.verao.endsOn, 140, 'Lisboa')
  track(A.marta, C.verao.startsOn, C.verao.endsOn, 95, 'Lisboa')
  track(B.fleet, C.fresco.startsOn, day(-1), 150, 'Lisboa')
  track(B.marta, C.fresco.startsOn, day(-1), 100, 'Lisboa')

  // --- casos ----------------------------------------------------------------------------------------
  const incidents: Db['incidents'] = [
    {
      id: id(),
      campaignVehicleId: B.fleet.id,
      plate: V.fleet.plate,
      campaignTitle: C.fresco.title,
      reporterName: bruno.name,
      type: 'DANO_VINIL',
      description: 'O canto do vinil na porta traseira esquerda está a levantar depois da lavagem.',
      status: 'OPEN',
      createdAt: at(-3),
    },
  ]
  const withdrawals: Db['withdrawals'] = []

  // --- pagamentos ---------------------------------------------------------------------------------
  const payouts: PayoutRequest[] = []
  const mkPayout = (
    o: Organization,
    camp: Campaign,
    cvList: CvRow[],
    installment: number,
    requestedDay: number,
    status: PayoutRequest['status'],
  ): PayoutRequest => {
    const lines = cvList.map((cv) => ({ campaignVehicleId: cv.id, plate: cv.plate, driverName: cv.driverName, amount: installmentAmount(camp) }))
    const amount = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100
    const vatAmount = vatOf(amount, o)
    const { periodFrom, periodTo } = installmentPeriod(camp, installment)
    const flow: PayoutRequest['status'][] = ['REQUESTED', 'AWAITING_INVOICE', 'INVOICE_UPLOADED', 'INVOICE_VALID', 'APPROVED', 'PAID']
    const upto = flow.indexOf(status)
    const p: PayoutRequest = {
      id: id(),
      beneficiaryOrgId: o.id,
      beneficiaryName: o.name,
      beneficiaryType: o.type,
      iban: o.iban,
      campaignId: camp.id,
      campaignTitle: `${camp.advertiserName.split(',')[0]} — ${camp.title}`,
      periodFrom,
      periodTo,
      installment,
      dueOn: installmentDates(camp)[installment - 1],
      amount,
      vatAmount,
      lines,
      status,
      paidBy: camp.paymentBy,
      payerName: camp.paymentBy === 'AGENCY' ? agency.name : viaMedia.name,
      invoice:
        upto >= 2
          ? {
              docType: o.type === 'FLEET' ? 'FATURA_RECIBO' : 'RECIBO_VERDE',
              fileName: o.type === 'FLEET' ? `FR_2026_${Math.floor(100 + rand() * 800)}.pdf` : `recibo_verde_${Math.floor(10 + rand() * 80)}.pdf`,
              amount: Math.round((amount + vatAmount) * 100) / 100,
              uploadedAt: at(requestedDay, 2),
            }
          : null,
      fundsReceived: true,
      batchId: null,
      history: flow
        .slice(0, upto + 1)
        .map((s, i) => ({ at: at(requestedDay + Math.min(i, 3) * 0.5), status: s, by: i < 3 ? o.name : camp.paymentBy === 'AGENCY' ? ana.name : sofia.name })),
      requestedAt: at(requestedDay),
      paidAt: status === 'PAID' ? at(requestedDay + 5) : null,
    }
    payouts.push(p)
    return p
  }

  const reqDay = (camp: Campaign, i: number) => Math.round((Date.parse(installmentDates(camp)[i - 1]) - T) / DAY) + 1
  // P — paga pela agência, para mostrar os dois a pagar: a última prestação da frota e a penúltima da Marta já têm o
  // recibo conferido e estão em A pagar; a última da Marta ainda está por enviar (ela carrega o recibo verde no teste).
  const instP = installmentDates(C.primavera).length
  for (let i = 1; i <= instP; i++) mkPayout(fleetLx, C.primavera, [P.fleet], i, reqDay(C.primavera, i), i === instP ? 'INVOICE_VALID' : 'PAID')
  for (let i = 1; i < instP; i++) mkPayout(marta, C.primavera, [P.marta], i, reqDay(C.primavera, i), i === instP - 1 ? 'INVOICE_VALID' : 'PAID')
  // A — paga pela agência à frota (os dois carros): prestações pagas menos a última, cuja fatura-recibo já foi enviada.
  const instA = installmentDates(C.verao).length
  for (let i = 1; i < instA; i++) mkPayout(fleetLx, C.verao, [A.fleet, A.marta], i, reqDay(C.verao, i), 'PAID')
  mkPayout(fleetLx, C.verao, [A.fleet, A.marta], instA, -45, 'INVOICE_UPLOADED')
  // B — paga pela Via Media: a frota e a Marta já enviaram o recibo da 1.ª prestação; a Via Media confere e paga.
  mkPayout(fleetLx, C.fresco, [B.fleet], 1, -1, 'INVOICE_UPLOADED')
  mkPayout(marta, C.fresco, [B.marta], 1, -1, 'INVOICE_UPLOADED')

  const batches: PaymentBatch[] = []

  // --- fluxo financeiro entre empresas --------------------------------------------------------------
  const receivables: Receivable[] = []
  const brandAmount: Record<string, number> = { primavera: 3600, verao: 3900, fresco: 6900, inverno: 0 }
  const today = day(0)
  const mkLegs = (key: keyof typeof C, brandPaid: number | null, brandDue: number) => {
    const camp = C[key]
    const title = `${camp.advertiserName.split(',')[0]} — ${camp.title}`
    receivables.push({
      id: id(),
      campaignId: camp.id,
      campaignTitle: title,
      leg: 'BRAND_TO_AGENCY',
      fromName: camp.advertiserName,
      toName: agency.name,
      toIban: agency.iban,
      amount: brandAmount[key] ?? 0,
      dueOn: day(brandDue),
      status: brandPaid !== null ? 'PAID' : 'PENDING',
      paidAt: brandPaid !== null ? at(brandPaid) : null,
      proofName: brandPaid !== null ? `comprovativo_${key}_marca.pdf` : null,
    })
    // Com o pacote que inclui os pagamentos, a empresa de publicidade paga à Via Media o total de cada prestação.
    if (camp.paymentBy !== 'VIA_MEDIA' || camp.status === 'OPEN') return
    const dates = installmentDates(camp)
    dates.forEach((dueOn, i) => {
      const paid = dueOn < today
      receivables.push({
        id: id(),
        campaignId: camp.id,
        campaignTitle: dates.length > 1 ? `${title} (${i + 1}/${dates.length})` : title,
        leg: 'AGENCY_TO_PLATFORM',
        installment: i + 1,
        fromName: agency.name,
        toName: viaMedia.name,
        toIban: viaMedia.iban,
        amount: Math.round(installmentAmount(camp) * camp.vehiclesRequired * 100) / 100,
        dueOn,
        status: paid ? 'PAID' : 'PENDING',
        paidAt: paid ? `${dueOn}T11:00:00.000Z` : null,
        proofName: paid ? `comprovativo_${key}_agencia_${i + 1}.pdf` : null,
      })
    })
  }
  // A marca ainda não pagou Frescos da Estação (Rota 1); Outono em Lisboa já está paga à agência.
  mkLegs('primavera', -160, -160)
  mkLegs('verao', null, 2)
  mkLegs('fresco', -50, -49)
  mkLegs('inverno', null, 50)

  // --- inventário potencial (rede além das contas de demonstração) ----------------------------------
  const inv: [string, string, number][] = [
    ['Lisboa', 'Lisboa', 0.42],
    ['Lisboa', 'Sintra', 0.16],
    ['Lisboa', 'Oeiras', 0.1],
    ['Lisboa', 'Amadora', 0.1],
    ['Lisboa', 'Loures', 0.08],
    ['Lisboa', 'Cascais', 0.08],
    ['Lisboa', 'Odivelas', 0.06],
    ['Porto', 'Porto', 0.4],
    ['Porto', 'Vila Nova de Gaia', 0.22],
    ['Porto', 'Matosinhos', 0.16],
    ['Porto', 'Maia', 0.12],
    ['Porto', 'Gondomar', 0.1],
    ['Setúbal', 'Almada', 0.4],
    ['Setúbal', 'Seixal', 0.3],
    ['Setúbal', 'Setúbal', 0.3],
    ['Braga', 'Braga', 0.65],
    ['Braga', 'Guimarães', 0.35],
    ['Faro', 'Faro', 0.3],
    ['Faro', 'Albufeira', 0.3],
    ['Faro', 'Loulé', 0.2],
    ['Faro', 'Portimão', 0.2],
    ['Coimbra', 'Coimbra', 0.8],
    ['Coimbra', 'Figueira da Foz', 0.2],
    ['Aveiro', 'Aveiro', 0.6],
    ['Aveiro', 'Santa Maria da Feira', 0.4],
    ['Leiria', 'Leiria', 0.7],
    ['Leiria', 'Caldas da Rainha', 0.3],
  ]
  // Totais por distrito; Lisboa e Porto seguem o exemplo do documento de fluxo (menos as contas que já existem na demo).
  const totals: Record<string, Record<Category, number>> = {
    Lisboa: { STANDARD: 1842, PREMIUM: 417, GREEN: 305, PLUS: 179 },
    Porto: { STANDARD: 736, PREMIUM: 160, GREEN: 118, PLUS: 74 },
    Setúbal: { STANDARD: 390, PREMIUM: 62, GREEN: 71, PLUS: 44 },
    Braga: { STANDARD: 210, PREMIUM: 31, GREEN: 38, PLUS: 22 },
    Faro: { STANDARD: 260, PREMIUM: 58, GREEN: 41, PLUS: 66 },
    Coimbra: { STANDARD: 150, PREMIUM: 22, GREEN: 27, PLUS: 13 },
    Aveiro: { STANDARD: 132, PREMIUM: 18, GREEN: 24, PLUS: 15 },
    Leiria: { STANDARD: 98, PREMIUM: 12, GREEN: 16, PLUS: 9 },
  }
  const inventoryBase: InventoryRow[] = []
  for (const [district, municipality, share] of inv)
    for (const category of ['STANDARD', 'PREMIUM', 'GREEN', 'PLUS'] as Category[])
      inventoryBase.push({ district, municipality, category, count: Math.round(totals[district][category] * share) })

  // --- notificações e eventos -------------------------------------------------------------------
  const notifications: Db['notifications'] = []
  const n = (userId: string, dayN: number, title: string, body: string, link: string | null, read = false) =>
    notifications.push({ id: id(), userId, at: at(dayN), title, body, link, read })
  n(ricardo.id, -2, 'Nova campanha disponível', `Fresco Market — ${C.inverno.title} procura 3 veículos em Lisboa.`, '/fleet/campaigns')
  n(martaU.id, -2, 'Nova campanha disponível', `Fresco Market — ${C.inverno.title}: veículos em Lisboa.`, '/driver/campaigns')
  n(
    sofia.id,
    -0.9,
    'Recibos para conferir',
    'Fresco Market — Outono em Lisboa: a frota e a Marta Silva enviaram o recibo da 1.ª prestação.',
    '/admin/payments/pay',
  )
  n(ana.id, -44, 'Campanha iniciada', 'Fresco Market — Outono em Lisboa está ativa com 2 veículos.', null, true)
  n(ana.id, -45, 'Recibo para conferir', `${fleetLx.name}: fatura-recibo da última prestação de Fresco Market — Frescos da Estação.`, '/agency/payments/pay')
  n(carolina.id, -44, 'Campanha iniciada', 'Fresco Market — Outono em Lisboa está ativa com 2 veículos.', `/brand/campaigns/${C.fresco.id}`, true)
  n(sofia.id, -1, 'Conta para validar', `${rotaSul.name} criou uma conta de frota.`, '/admin/accounts')
  n(sofia.id, -1, 'Documento por rever', `${V.rotaSul.plate}: certificado de matrícula enviado. Aprove ou rejeite em Documentos.`, '/admin/documents')
  n(sofia.id, -0.3, 'Carro fora da lista', `${fleetLx.name} pediu a inclusão de um BYD Sealion 7 de 2025.`, '/admin/vehicles')
  n(sofia.id, -3, 'Incidente reportado', `${V.fleet.plate} (Outono em Lisboa): vinil a levantar.`, '/admin/problems?tab=i')

  const events: Db['events'] = []
  const ev = (camp: Campaign, dayN: number, type: string, message: string) => events.push({ id: id(), at: at(dayN), campaignId: camp.id, type, message })
  for (const camp of Object.values(C))
    if (camp.publishedAt) ev(camp, Math.round((Date.parse(camp.publishedAt) - T) / DAY), 'CampaignPublished', 'Campanha publicada e contrato congelado')
  for (const [camp, set, inst, start] of [
    [C.primavera, P, -236, -235],
    [C.verao, A, -141, -140],
    [C.fresco, B, -44, -42],
  ] as const) {
    ev(camp, start - 10, 'CampaignFilled', 'Todas as vagas preenchidas')
    for (const cv of Object.values(set)) ev(camp, inst, 'VinylInstalled', `Vinil instalado em ${cv.plate}`)
    ev(camp, start, 'CampaignStarted', 'Campanha iniciada com 2 veículos')
  }
  ev(C.primavera, -150, 'CampaignEnded', 'Campanha terminada')
  for (const cv of Object.values(P)) ev(C.primavera, -149, 'VinylRemoved', `Vinil removido de ${cv.plate}`)
  ev(C.verao, -51, 'CampaignEnded', 'Campanha terminada')
  for (const cv of Object.values(A)) ev(C.verao, -50, 'VinylRemoved', `Vinil removido de ${cv.plate}`)

  // Repasses da frota à Marta em Frescos da Estação: todos os meses pagos menos o último.
  const monthsOf = (camp: Campaign) => {
    const out: string[] = []
    const end = Math.min(Date.parse(camp.endsOn), T)
    for (
      let t = Date.parse(`${camp.startsOn.slice(0, 7)}-01T00:00:00Z`);
      t <= end;
      t = Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() + 1, 1)
    )
      out.push(new Date(t).toISOString().slice(0, 7))
    return out
  }
  const paidMonths = monthsOf(C.verao).slice(0, -1)
  const driverPaymentsPaid = Object.fromEntries(paidMonths.map((m, i) => [`${martaU.id}:${C.verao.id}:${m}`, at(-130 + i * 30)]))

  // Cobranças do plano das campanhas que já ativaram: as datas que já passaram estão pagas.
  const planCharges = campaigns
    .filter((c) => c.startedAt)
    .flatMap((c) => planChargesFor(c, c.vehiclesConfirmed || c.vehiclesRequired, agencyPlanDef, id))
    .map((ch) => (ch.dueOn < today ? { ...ch, status: 'PAID' as const, paidAt: `${ch.dueOn}T11:00:00.000Z` } : ch))

  return {
    schema: SCHEMA,
    servicePlans: plans,
    planCharges,
    clockOffsetMs: 0,
    orgs,
    users,
    vehicles,
    documents,
    invitations: [],
    accountInvites: [],
    changeRequests: [],
    campaigns,
    offers,
    cvs,
    photos,
    incidents,
    withdrawals,
    payouts,
    batches,
    receivables,
    audit: [],
    notifications,
    events,
    reputation: [],
    vehicleRequests: [
      {
        id: id(),
        orgId: fleetLx.id,
        orgName: fleetLx.name,
        requestedBy: ricardo.name,
        brand: 'BYD',
        model: 'Sealion 7',
        year: 2025,
        note: 'SUV elétrico novo na frota, ainda não aparece na lista.',
        status: 'PENDING',
        categories: [],
        createdAt: at(-0.3),
      },
    ],
    catalogExtra: [],
    catalogUpdatedAt: UBER_LIST_DATE,
    catalogReminderAt: null,
    driverPaymentsPaid,
    pendingConversions: [],
    fleetInvites: [],
    // A Marta está associada à Lisboa TVDE: a frota pode inscrever o carro dela, e ela continua a entrar sozinha.
    fleetLinks: [{ fleetOrgId: fleetLx.id, independentOrgId: marta.id, userId: martaU.id, since: at(-200) }],
    campaignInvites: [],
    // A Lisboa TVDE paga à Marta 60 € por mês nas Frescos da Estação, em que o carro dela entrou pela frota.
    driverPayoutRates: { [`${fleetLx.id}:${C.verao.id}`]: 60 },
    // Cada mês já pago guarda o valor com que foi pago: mudar o valor do repasse depois não o altera.
    driverPaymentAmounts: Object.fromEntries(Object.keys(driverPaymentsPaid).map((k) => [k, 60])),
    paymentAlerts: [],
    pricing: rules,
    inventoryBase,
    nonces: {},
    idempotency: {},
    jobs: [],
    tracking: {
      [martaU.id]: {
        consent: true,
        lastPoint: null,
        acceptedPoints: 18240,
        rejectedPoints: 12,
        rejectedReasons: { PRECISAO_BAIXA: 12 },
        lastBatchAt: at(0, -1),
      },
      [bruno.id]: { consent: false, lastPoint: null, acceptedPoints: 0, rejectedPoints: 0, rejectedReasons: {}, lastBatchAt: null },
    },
    revokedSessions: [],
  }
}
