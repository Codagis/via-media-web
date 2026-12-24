import { describe, expect, it } from 'vitest'
import type { AccountInviteInput, AuditEntry, Campaign, CampaignVehicle, Offer, Organization, PaymentBatch, PayoutRequest, Vehicle } from '@/shared/api/types'
import { accountInviteErrors, nifKey } from './accounts'
import { entryHash, GENESIS, verifyChain } from './audit'
import { isValidIban, isValidNif, makeNif, makePtIban } from './fiscal'
import { filterAndMeasure } from './geo'
import { installmentDates, installmentPeriod, payoutEligibility } from './payout'
import { DEFAULT_PRICING_RULES, quote } from './pricing'
import { applyPlan, DEFAULT_PLANS, planChargesFor, planHas } from './plans'
import { DomainError, reserveVehicles, vehicleIneligibility, zoneOf } from './reservation'
import { toCsv, toSepaXml } from './sepa'
import { CAMPAIGN_VEHICLE, canTransition, IllegalTransitionError, PAYOUT, transition } from './stateMachine'
import { acceptsParticipants, audienceAllows, monthlyAmount } from '@/shared/lib/format'
import { categoriesFor } from '@/shared/lib/vehicleCatalog'
import { isPlate, isPostalCode, maskIban, maskPlate, maskPostalCode, nifProblem, phoneProblem } from '@/shared/lib/fields'
import { getDb, setDb, type CvRow, type Db } from '../db'
import { runScheduler, startCampaignIfReady } from '../scheduler'

const campaign = (over: Partial<Campaign> = {}): Campaign => ({
  id: 'c1',
  agencyOrgId: 'ag',
  agencyName: 'Agência',
  advertiserName: 'Marca',
  title: 'Campanha',
  monthlyAmount: 300,
  amountPerVehicle: 300,
  paymentPlan: { kind: 'MONTHLY', day: 1 },
  startsOn: '2026-11-01',
  endsOn: '2026-11-30',
  vehiclesRequired: 3,
  vehiclesConfirmed: 0,
  categories: ['STANDARD'],
  districts: ['Lisboa'],
  zones: [{ scope: 'DISTRICT', district: 'Lisboa', municipality: null, vehicles: 3 }],
  targetZone: 'Lisboa',
  applicationTypes: ['FRONT_DOORS', 'REAR_DOORS'],
  vinylSize: 'MEDIUM',
  minDailyKm: null,
  installation: { date: '2026-10-31', time: '09:00', location: 'Loures' },
  removal: { date: '2026-12-01', time: '09:00', location: 'Loures' },
  removalByInstaller: true,
  conditions: '',
  installRules: [],
  damagePolicy: 'DO_NOT_APPLY',
  advertiserOrgId: null,
  logoUrl: null,
  removalConditions: '',
  claimDays: 7,
  paymentBy: 'VIA_MEDIA',
  brandColor: '#000',
  status: 'OPEN',
  snapshot: null,
  quote: null,
  createdAt: '2026-10-01T00:00:00Z',
  publishedAt: '2026-10-02T00:00:00Z',
  filledAt: null,
  startedAt: null,
  completedAt: null,
  version: 1,
  ...over,
})

const vehicle = (id: string, over: Partial<Vehicle> = {}): Vehicle => ({
  id,
  ownerOrgId: 'fleet',
  plate: `AA-0${id}-BB`,
  brand: 'Toyota',
  model: 'Corolla',
  year: 2021,
  bodyType: 'Sedan',
  categories: ['STANDARD'],
  district: 'Lisboa',
  municipality: 'Lisboa',
  status: 'ACTIVE',
  driverId: null,
  createdAt: '',
  version: 0,
  ...over,
})

const offer = (n: number, status: Offer['status'] = 'ACCEPTED'): Offer => ({
  id: 'o1',
  campaignId: 'c1',
  orgId: 'fleet',
  orgName: 'Frota',
  vehiclesOffered: n,
  status,
  acceptance: null,
  createdAt: '',
})

let seq = 0
const newId = () => `id${++seq}`

describe('PricingEngine', () => {
  it('multiplica base, cidade, aplicação, tamanho e meses', () => {
    const q = quote({
      categories: ['STANDARD'],
      districts: ['Lisboa'],
      startsOn: '2026-01-01',
      endsOn: '2026-01-30',
      applicationTypes: ['FRONT_DOORS', 'REAR_DOORS'],
      vinylSize: 'MEDIUM',
      vehiclesRequired: 10,
    })
    // 110 × 1,15 × 1 × 1 × 1 mês = 126,5 → arredonda a múltiplos de 5
    expect(q.amountPerVehicle).toBe(125)
    expect(q.participantsTotal).toBe(1250)
    expect(q.platformFee).toBe(275)
    expect(q.agencyTotal).toBe(1525)
  })

  it('usa a categoria mais cara como sugestão por mês e aplica o desconto de duração', () => {
    const q = quote(
      {
        categories: ['STANDARD', 'PLUS'],
        districts: ['Porto'],
        startsOn: '2026-01-01',
        endsOn: '2026-06-29',
        applicationTypes: ['FULL_WRAP'],
        vinylSize: 'LARGE',
        vehiclesRequired: 1,
      },
      DEFAULT_PRICING_RULES,
    )
    const plus = q.breakdown.find((b) => b.category === 'PLUS')!.perVehicle
    expect(q.months).toBe(6)
    expect(q.suggestedMonthly).toBe(Math.round(plus / 6 / 5) * 5)
    expect(q.amountPerVehicle).toBe(q.suggestedMonthly * 6)
    expect(q.factors.find((f) => f.label === 'Desconto de duração')?.value).toBe('−10%')
  })

  it('o valor por mês indicado pela empresa de publicidade substitui a sugestão', () => {
    const q = quote({
      monthlyAmount: 70,
      categories: ['STANDARD'],
      districts: ['Lisboa'],
      startsOn: '2026-01-01',
      endsOn: '2026-03-31',
      applicationTypes: ['FRONT_DOORS', 'REAR_DOORS'],
      vinylSize: 'MEDIUM',
      vehiclesRequired: 2,
    })
    expect(q.monthlyAmount).toBe(70)
    expect(q.amountPerVehicle).toBe(210)
    expect(q.participantsTotal).toBe(420)
  })
})

describe('Valor por mês', () => {
  it('divide o valor da campanha pela duração, sem passar do total em campanhas curtas', () => {
    expect(monthlyAmount({ amountPerVehicle: 810, startsOn: '2026-01-01', endsOn: '2026-03-31' })).toBe(270)
    expect(monthlyAmount({ amountPerVehicle: 100, startsOn: '2026-01-01', endsOn: '2026-01-10' })).toBe(100)
  })
})

describe('Validação fiscal', () => {
  it('IBAN PT gerado passa no mod 97 e um dígito trocado falha', () => {
    const iban = makePtIban('003500010000876543219')
    expect(isValidIban(iban)).toBe(true)
    expect(isValidIban(iban.slice(0, -1) + ((Number(iban.at(-1)) + 1) % 10))).toBe(false)
  })

  it('NIF com dígito de controlo', () => {
    const nif = makeNif('23456789')
    expect(isValidNif(nif)).toBe(true)
    expect(isValidNif(nif.slice(0, 8) + ((Number(nif[8]) + 1) % 10))).toBe(false)
  })

  it('NIF de pessoa começado por 3 é aceite', () => {
    expect(isValidNif(makeNif('31234567'))).toBe(true)
    expect(isValidNif(makeNif('41234567'))).toBe(false)
  })
})

describe('Máquina de estados', () => {
  it('segue o caminho principal e recusa saltos', () => {
    expect(canTransition(CAMPAIGN_VEHICLE, 'RESERVED', 'AWAITING_CONFIRMATION')).toBe(true)
    expect(canTransition(CAMPAIGN_VEHICLE, 'RESERVED', 'INSTALLED')).toBe(false)
    expect(canTransition(PAYOUT, 'APPROVED', 'PAID')).toBe(true)
    expect(canTransition(PAYOUT, 'REQUESTED', 'PAID')).toBe(false)
    // sem remoção gerida na plataforma, o veículo conclui no fim da campanha
    expect(canTransition(CAMPAIGN_VEHICLE, 'ACTIVE', 'COMPLETED')).toBe(true)
  })

  it('descarta a transição quando outro processo mudou o estado antes (UPDATE … WHERE status = :esperado)', () => {
    const cv = { status: 'CONFIRMED' as const }
    expect(() => transition('cv', CAMPAIGN_VEHICLE, cv, 'FINAL_CONFIRMED', 'AWAITING_CONFIRMATION')).toThrow(IllegalTransitionError)
    expect(transition('cv', CAMPAIGN_VEHICLE, { status: 'CONFIRMED' }, 'FINAL_CONFIRMED', 'CONFIRMED').status).toBe('FINAL_CONFIRMED')
  })
})

describe('Reserva sem overbooking', () => {
  it('reserva enquanto houver vagas e incrementa o contador', () => {
    const c = campaign()
    const cvs = reserveVehicles({
      campaign: c,
      offer: offer(2),
      vehicles: [vehicle('1'), vehicle('2')],
      allCampaigns: [c],
      allCampaignVehicles: [],
      newId,
      now: '',
    })
    expect(cvs).toHaveLength(2)
    expect(c.vehiclesConfirmed).toBe(2)
    expect(cvs.every((x) => x.status === 'RESERVED')).toBe(true)
  })

  it('a última vaga não é vendida duas vezes', () => {
    const c = campaign({ vehiclesConfirmed: 2 })
    expect(() =>
      reserveVehicles({ campaign: c, offer: offer(2), vehicles: [vehicle('1'), vehicle('2')], allCampaigns: [c], allCampaignVehicles: [], newId, now: '' }),
    ).toThrow(DomainError)
    expect(c.vehiclesConfirmed).toBe(2)
  })

  it('o mesmo veículo não entra em duas campanhas com períodos sobrepostos', () => {
    const other = campaign({
      id: 'c0',
      title: 'Outra',
      startsOn: '2026-11-15',
      endsOn: '2026-12-15',
      installation: { date: '2026-11-14', time: '09:00', location: '' },
      removal: { date: '2026-12-16', time: '09:00', location: '' },
    })
    const booked = { vehicleId: '1', campaignId: 'c0', campaignTitle: 'Outra', status: 'ACTIVE' } as CampaignVehicle
    const c = campaign()
    try {
      reserveVehicles({ campaign: c, offer: offer(1), vehicles: [vehicle('1')], allCampaigns: [c, other], allCampaignVehicles: [booked], newId, now: '' })
      expect.unreachable()
    } catch (e) {
      expect((e as DomainError).code).toBe('VEHICLE_ALREADY_BOOKED')
    }
    expect(c.vehiclesConfirmed).toBe(0)
  })

  it('sem remoção agendada, o veículo fica livre logo depois do fim da campanha', () => {
    const other = campaign({
      id: 'c0',
      title: 'Outra',
      startsOn: '2026-09-01',
      endsOn: '2026-10-30',
      installation: { date: '2026-08-30', time: '09:00', location: '' },
      removal: null,
      removalByInstaller: false,
    })
    const booked = { vehicleId: '1', campaignId: 'c0', campaignTitle: 'Outra', status: 'ACTIVE' } as CampaignVehicle
    const c = campaign()
    const created = reserveVehicles({
      campaign: c,
      offer: offer(1),
      vehicles: [vehicle('1')],
      allCampaigns: [c, other],
      allCampaignVehicles: [booked],
      newId,
      now: '',
    })
    expect(created).toHaveLength(1)
  })

  it('a zona da campanha pode ser um distrito inteiro ou um concelho', () => {
    const concelho = campaign({ zones: [{ scope: 'MUNICIPALITY', district: 'Lisboa', municipality: 'Sintra', vehicles: 3 }] })
    expect(vehicleIneligibility(vehicle('1', { district: 'Lisboa', municipality: 'Sintra' }), concelho, [concelho], [])).toBeNull()
    expect(vehicleIneligibility(vehicle('1', { district: 'Lisboa', municipality: 'Oeiras' }), concelho, [concelho], [])).toBe('fora da zona da campanha')
    const distrito = campaign({ zones: [{ scope: 'DISTRICT', district: 'Lisboa', municipality: null, vehicles: 3 }] })
    expect(vehicleIneligibility(vehicle('1', { district: 'Lisboa', municipality: 'Oeiras' }), distrito, [distrito], [])).toBeNull()
    expect(vehicleIneligibility(vehicle('1', { district: 'Porto', municipality: 'Porto' }), distrito, [distrito], [])).toBe('fora da zona da campanha')
  })

  it('cada local tem as suas vagas: carros de um local não preenchem as do outro', () => {
    const c = campaign({
      zones: [
        { scope: 'DISTRICT', district: 'Lisboa', municipality: null, vehicles: 1 },
        { scope: 'DISTRICT', district: 'Porto', municipality: null, vehicles: 2 },
      ],
    })
    expect(() =>
      reserveVehicles({ campaign: c, offer: offer(2), vehicles: [vehicle('1'), vehicle('2')], allCampaigns: [c], allCampaignVehicles: [], newId, now: '' }),
    ).toThrow(/Lisboa/)
    expect(c.vehiclesConfirmed).toBe(0)
    const [cv] = reserveVehicles({ campaign: c, offer: offer(1), vehicles: [vehicle('1')], allCampaigns: [c], allCampaignVehicles: [], newId, now: '' })
    expect(cv.zone).toBe('Lisboa')
    expect(vehicleIneligibility(vehicle('2'), c, [c], [cv])).toBe('sem vagas em Lisboa')
    expect(vehicleIneligibility(vehicle('3', { district: 'Porto', municipality: 'Maia' }), c, [c], [cv])).toBeNull()
  })

  it('o concelho conta antes do distrito, e o território nacional aceita qualquer carro', () => {
    const c = campaign({
      zones: [
        { scope: 'DISTRICT', district: 'Lisboa', municipality: null, vehicles: 2 },
        { scope: 'MUNICIPALITY', district: 'Lisboa', municipality: 'Sintra', vehicles: 1 },
      ],
    })
    expect(zoneOf(vehicle('1', { municipality: 'Sintra' }), c)?.municipality).toBe('Sintra')
    expect(zoneOf(vehicle('1', { municipality: 'Oeiras' }), c)?.municipality).toBeNull()
    const pais = campaign({ zones: [{ scope: 'NATIONAL', district: null, municipality: null, vehicles: 5 }] })
    expect(vehicleIneligibility(vehicle('1', { district: 'Faro', municipality: 'Loulé' }), pais, [pais], [])).toBeNull()
  })

  it('a campanha só aparece para carros que fazem uma das categorias dela', () => {
    const premium = campaign({ categories: ['PREMIUM'] })
    expect(vehicleIneligibility(vehicle('1'), premium, [premium], [])).toBe('este carro não faz as categorias da campanha')
    expect(vehicleIneligibility(vehicle('2', { categories: ['STANDARD', 'GREEN', 'PREMIUM'] }), premium, [premium], [])).toBeNull()
    const [cv] = reserveVehicles({
      campaign: premium,
      offer: offer(1),
      vehicles: [vehicle('2', { categories: ['STANDARD', 'GREEN', 'PREMIUM'] })],
      allCampaigns: [premium],
      allCampaignVehicles: [],
      newId,
      now: '',
    })
    expect(cv.category).toBe('PREMIUM')
  })

  it('exige termos aceites', () => {
    const c = campaign()
    expect(() =>
      reserveVehicles({ campaign: c, offer: offer(1, 'PLEDGED'), vehicles: [vehicle('1')], allCampaigns: [c], allCampaignVehicles: [], newId, now: '' }),
    ).toThrow(/termos/i)
  })
})

describe('Categorias pela lista da Uber', () => {
  it('um carro faz várias categorias, conforme a marca e o modelo', () => {
    expect(categoriesFor('Tesla', 'Model 3')).toEqual(['STANDARD', 'GREEN', 'PREMIUM'])
    expect(categoriesFor('Volkswagen', 'Touran')).toEqual(['STANDARD', 'PLUS', 'PREMIUM'])
  })

  it('o ano não muda as categorias', () => {
    expect(categoriesFor('Toyota', 'Corolla')).toEqual(['STANDARD'])
    expect(categoriesFor('Marca', 'Inexistente')).toEqual([])
  })
})

describe('Início da campanha', () => {
  const installing = (statuses: CvRow['status'][]) => {
    const c = campaign({
      status: 'INSTALLING',
      startsOn: '2020-01-01',
      endsOn: '2030-01-01',
      installation: { date: '2020-01-01', time: '09:00', location: '' },
    })
    const cvs = statuses.map(
      (status, i) =>
        ({
          id: `cv${i}`,
          campaignId: c.id,
          orgId: 'o',
          plate: `AA-0${i}-AA`,
          status,
          slot: c.installation,
          statusChangedAt: '2020-01-01T00:00:00Z',
          t48: {},
          t24: {},
          dailyKm: {},
          cityKm: {},
        }) as unknown as CvRow,
    )
    setDb({
      campaigns: [c],
      cvs,
      orgs: [],
      users: [],
      vehicles: [],
      notifications: [],
      events: [],
      audit: [],
      receivables: [],
      reputation: [],
      paymentAlerts: [],
      payouts: [],
      catalogExtra: [],
      catalogUpdatedAt: '2099-01-01',
      clockOffsetMs: 0,
    } as unknown as Db)
    return c
  }

  it('não inicia pela data: espera a baixa do instalador em todos os veículos', () => {
    const c = installing(['INSTALLED', 'FINAL_CONFIRMED'])
    runScheduler()
    expect(c.status).toBe('INSTALLING')
    expect(c.startedAt).toBeNull()
  })

  it('inicia quando todos têm baixa: instalou, recusou por dano ou não compareceu', () => {
    const c = installing(['INSTALLED', 'NO_SHOW', 'REJECTED_DAMAGE'])
    startCampaignIfReady(c)
    expect(c.status).toBe('ACTIVE')
    expect(c.startedAt).not.toBeNull()
    expect(getDb().cvs[0].status).toBe('ACTIVE')
    expect(getDb().cvs[1].status).toBe('NO_SHOW')
  })

  it('sem nenhum carro instalado, não inicia', () => {
    const c = installing(['NO_SHOW'])
    startCampaignIfReady(c)
    expect(c.status).toBe('INSTALLING')
  })
})

describe('Fim da campanha', () => {
  const ended = (over: Partial<Campaign>) => {
    const c = campaign({
      status: 'ACTIVE',
      startsOn: '2020-01-01',
      endsOn: '2020-02-01',
      installation: { date: '2020-01-01', time: '09:00', location: '' },
      ...over,
    })
    const cv = {
      id: 'cv1',
      campaignId: c.id,
      orgId: 'o',
      plate: 'AA-00-AA',
      status: 'ACTIVE',
      slot: c.installation,
      statusChangedAt: '2020-01-01T00:00:00Z',
      installedAt: '2020-01-01T00:00:00Z',
      dailyKm: {},
      cityKm: {},
      lastPos: null,
      trackedUntil: null,
    } as unknown as CvRow
    setDb({
      campaigns: [c],
      cvs: [cv],
      orgs: [],
      users: [],
      vehicles: [],
      notifications: [],
      events: [],
      audit: [],
      receivables: [],
      reputation: [],
      paymentAlerts: [],
      payouts: [],
      catalogExtra: [],
      catalogUpdatedAt: '2099-01-01',
      clockOffsetMs: 0,
    } as unknown as Db)
    runScheduler()
    return { campaign: getDb().campaigns[0], cv: getDb().cvs[0] }
  }

  it('sem remoção gerida na plataforma, veículo e campanha concluem sozinhos', () => {
    const noRemoval = ended({ removal: null, removalByInstaller: false })
    expect(noRemoval.cv.status).toBe('COMPLETED')
    expect(noRemoval.campaign.status).toBe('COMPLETED')
    const outside = ended({ removalByInstaller: false })
    expect(outside.cv.status).toBe('COMPLETED')
  })

  it('sem prazo de reclamação, o veículo removido conclui logo', () => {
    const c = campaign({
      status: 'REMOVING',
      claimDays: null,
      startsOn: '2020-01-01',
      endsOn: '2020-02-01',
      installation: { date: '2020-01-01', time: '09:00', location: '' },
    })
    const cv = {
      id: 'cv1',
      campaignId: c.id,
      orgId: 'o',
      plate: 'AA-00-AA',
      status: 'REMOVED',
      claimDeadline: null,
      slot: c.installation,
      statusChangedAt: '2020-01-01T00:00:00Z',
      dailyKm: {},
      cityKm: {},
    } as unknown as CvRow
    setDb({
      campaigns: [c],
      cvs: [cv],
      orgs: [],
      users: [],
      vehicles: [],
      notifications: [],
      events: [],
      audit: [],
      receivables: [],
      reputation: [],
      paymentAlerts: [],
      payouts: [],
      catalogExtra: [],
      catalogUpdatedAt: '2099-01-01',
      clockOffsetMs: 0,
    } as unknown as Db)
    runScheduler()
    expect(getDb().cvs[0].status).toBe('COMPLETED')
    expect(getDb().campaigns[0].status).toBe('COMPLETED')
  })

  it('com remoção pelo instalador, fica à espera da remoção', () => {
    const r = ended({ removalByInstaller: true })
    expect(r.cv.status).toBe('ACTIVE')
    expect(r.campaign.status).toBe('REMOVING')
  })
})

describe('Pedido de pagamento', () => {
  const org = { id: 'fleet', type: 'FLEET', name: 'Frota', iban: makePtIban('003500010000876543219') } as Organization
  // 90 dias: 3 prestações mensais de 300 € por carro, no dia 1 de cada mês
  const c = campaign({
    status: 'ACTIVE',
    startsOn: '2026-09-01',
    endsOn: '2026-11-29',
    monthlyAmount: 300,
    amountPerVehicle: 900,
    paymentPlan: { kind: 'MONTHLY', day: 1 },
  })
  const cvs = [
    { id: 'cv1', campaignId: 'c1', orgId: 'fleet', status: 'ACTIVE', plate: 'AA', driverName: 'Ana' },
    { id: 'cv2', campaignId: 'c1', orgId: 'fleet', status: 'ACTIVE', plate: 'BB', driverName: 'Rui' },
  ] as CampaignVehicle[]

  it('as prestações seguem o plano: uma por mês no dia escolhido, ou uma só na data', () => {
    expect(installmentDates(c)).toEqual(['2026-10-01', '2026-11-01', '2026-12-01'])
    expect(installmentPeriod(c, 2)).toEqual({ periodFrom: '2026-10-01', periodTo: '2026-10-31' })
    expect(installmentDates({ ...c, paymentPlan: { kind: 'SINGLE', date: '2026-12-05' } })).toEqual(['2026-12-05'])
    // dia 31 em fevereiro passa para o último dia do mês
    expect(installmentDates({ ...c, startsOn: '2027-01-15', endsOn: '2027-02-13', paymentPlan: { kind: 'MONTHLY', day: 31 } })).toEqual(['2027-02-28'])
  })

  it('a frota carrega a fatura-recibo a partir da data da prestação, com o IVA à parte', () => {
    const before = payoutEligibility({ org, campaign: c, campaignVehicles: cvs, previous: [], now: '2026-09-30T12:00:00Z' })
    expect(before.eligible).toBe(false)
    expect(before.nextAllowedAt).toBe('2026-10-01')
    const e = payoutEligibility({ org, campaign: c, campaignVehicles: cvs, previous: [], now: '2026-10-01T09:00:00Z' })
    expect(e.eligible).toBe(true)
    expect(e.installment).toBe(1)
    expect(e.lines).toHaveLength(2)
    expect(e.estimatedAmount).toBe(600)
    expect(e.vatAmount).toBe(138)
  })

  it('o independente isento de IVA recebe só o valor', () => {
    const indep = { ...org, id: 'ind', type: 'INDEPENDENT', vatRegime: 'EXEMPT' } as Organization
    const e = payoutEligibility({ org: indep, campaign: c, campaignVehicles: [{ ...cvs[0], orgId: 'ind' }], previous: [], now: '2026-10-02T09:00:00Z' })
    expect(e.estimatedAmount).toBe(300)
    expect(e.vatAmount).toBe(0)
    expect(
      payoutEligibility({
        org: { ...indep, vatRegime: 'NORMAL' },
        campaign: c,
        campaignVehicles: [{ ...cvs[0], orgId: 'ind' }],
        previous: [],
        now: '2026-10-02T09:00:00Z',
      }).vatAmount,
    ).toBe(69)
  })

  it('sem IBAN validado pela administração, não pede', () => {
    const e = payoutEligibility({ org: { ...org, iban: null }, campaign: c, campaignVehicles: cvs, previous: [], now: '2026-10-02T12:00:00Z' })
    expect(e.eligible).toBe(false)
    expect(e.reasons.join(' ')).toMatch(/IBAN/)
  })

  it('com a 1.ª prestação pedida, a seguinte só a partir da sua data', () => {
    const prev = { campaignId: 'c1', beneficiaryOrgId: 'fleet', status: 'PAID', installment: 1 } as PayoutRequest
    const e = payoutEligibility({ org, campaign: c, campaignVehicles: cvs, previous: [prev], now: '2026-10-20T12:00:00Z' })
    expect(e.eligible).toBe(false)
    expect(e.installment).toBe(2)
    expect(e.nextAllowedAt).toBe('2026-11-01')
  })
})

describe('Confirmação e liberação das vagas', () => {
  const at = (cvStatus: CvRow['status'], hoursBefore: number) => {
    const slot = new Date(Date.now() + hoursBefore * 3_600_000)
    const installation = { date: slot.toISOString().slice(0, 10), time: slot.toISOString().slice(11, 16), location: 'Loures' }
    const c = campaign({ status: 'OPEN', vehiclesConfirmed: 1, installation, startsOn: '2099-01-01', endsOn: '2099-02-01' })
    const cv = {
      id: 'cv1',
      campaignId: c.id,
      orgId: 'o',
      plate: 'AA-00-AA',
      status: cvStatus,
      slot: installation,
      statusChangedAt: '2020-01-01T00:00:00Z',
      t48: { sentAt: '2020-01-01T00:00:00Z', answeredAt: null, answer: null },
      t24: { sentAt: null, answeredAt: null, answer: null },
      dailyKm: {},
      cityKm: {},
    } as unknown as CvRow
    setDb({
      campaigns: [c],
      cvs: [cv],
      orgs: [],
      users: [],
      vehicles: [],
      notifications: [],
      events: [],
      audit: [],
      receivables: [],
      reputation: [],
      paymentAlerts: [],
      payouts: [],
      catalogExtra: [],
      catalogUpdatedAt: '2099-01-01',
      clockOffsetMs: 0,
    } as unknown as Db)
    runScheduler()
    return { cv: getDb().cvs[0], campaign: getDb().campaigns[0] }
  }

  it('o pedido de confirmação sai 72 h antes', () => {
    expect(at('RESERVED', 80).cv.status).toBe('RESERVED')
    expect(at('RESERVED', 70).cv.status).toBe('AWAITING_CONFIRMATION')
  })

  it('sem resposta, a vaga é liberada sozinha 48 h antes e volta à lista', () => {
    expect(at('AWAITING_CONFIRMATION', 50).cv.status).toBe('AWAITING_CONFIRMATION')
    const r = at('AWAITING_CONFIRMATION', 40)
    expect(r.cv.status).toBe('RELEASED')
    expect(r.campaign.vehiclesConfirmed).toBe(0)
  })

  it('24 h antes as inscrições fecham, e o lembrete não muda a participação', () => {
    expect(at('CONFIRMED', 30).campaign.enrollmentClosed).toBeFalsy()
    const r = at('CONFIRMED', 10)
    expect(r.campaign.enrollmentClosed).toBe(true)
    expect(r.cv.status).toBe('FINAL_CONFIRMED')
    expect(r.cv.t24.sentAt).not.toBeNull()
  })
})

describe('Quem pode participar e até quando', () => {
  it('a campanha pode ser só para frotas ou só para independentes', () => {
    expect(audienceAllows({}, 'INDEPENDENT')).toBe(true)
    expect(audienceAllows({ audience: 'FLEETS' }, 'FLEET')).toBe(true)
    expect(audienceAllows({ audience: 'FLEETS' }, 'INDEPENDENT')).toBe(false)
    expect(audienceAllows({ audience: 'INDEPENDENTS' }, 'FLEET')).toBe(false)
  })

  it('depois de as inscrições fecharem, já não entra ninguém', () => {
    expect(acceptsParticipants({ status: 'OPEN' })).toBe(true)
    expect(acceptsParticipants({ status: 'OPEN', enrollmentClosed: true })).toBe(false)
    expect(acceptsParticipants({ status: 'FILLED' })).toBe(false)
  })
})

describe('Regras dos campos (as da Austera)', () => {
  it('formata IBAN, matrícula e código postal enquanto se escreve', () => {
    expect(maskIban('pt50003500010000876543219')).toBe('PT50 0035 0001 00008765432 19')
    expect(maskPlate('aa12bc')).toBe('AA-12-BC')
    expect(isPlate('AA-12-BC')).toBe(true)
    expect(maskPostalCode('1250146')).toBe('1250-146')
    expect(isPostalCode('1250-14')).toBe(false)
  })

  it('explica o que está mal no NIF e no telefone', () => {
    expect(nifProblem('1234')).toMatch(/faltam 5/)
    expect(nifProblem(makeNif('23456789'))).toBe('')
    expect(nifProblem('234567891')).toMatch(/não existe/)
    expect(phoneProblem('+351 912345678')).toBe('')
    expect(phoneProblem('+351 0912345678')).toMatch(/começar por 0/)
    expect(phoneProblem('+351 91234')).toMatch(/entre 9 e 12/)
  })
})

describe('Exportação do lote', () => {
  const batch: PaymentBatch = {
    id: 'b',
    reference: 'VM-LOTE-2026-0012',
    createdAt: '2026-10-27T10:00:00Z',
    createdBy: 'Pedro',
    status: 'GENERATED',
    items: [
      { payoutId: 'p1', beneficiaryName: 'João Ferreira', iban: makePtIban('001000006677889900112'), amount: 120.5, campaignTitle: 'Café & Cia' },
      { payoutId: 'p2', beneficiaryName: 'Frota <Norte>', iban: makePtIban('001800002345098761207'), amount: 1000, campaignTitle: 'Outra' },
    ],
    total: 1120.5,
    exportedAt: null,
    paidAt: null,
  }
  it('gera SEPA pain.001 com totais de controlo e texto seguro', () => {
    const xml = toSepaXml(batch, { name: 'Via Media, Lda.', iban: makePtIban('003300000045678912305') }, '2026-10-28')
    expect(xml).toContain('<NbOfTxs>2</NbOfTxs>')
    expect(xml).toContain('<CtrlSum>1120.50</CtrlSum>')
    expect(xml).toContain('<Nm>Joao Ferreira</Nm>')
    expect(xml).not.toContain('<Norte>')
  })
  it('gera CSV para Excel pt-PT', () => {
    const csv = toCsv(batch)
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv).toContain(';120,50;')
    expect(csv).toContain('TOTAL;1120,50')
  })
})

describe('Auditoria encadeada', () => {
  it('deteta alteração de uma linha', async () => {
    const entries: AuditEntry[] = []
    let prev = GENESIS
    for (let i = 1; i <= 3; i++) {
      const body = {
        id: `a${i}`,
        seq: i,
        at: `2026-10-0${i}T00:00:00Z`,
        actor: 'x',
        action: 'y',
        resource: 'z',
        before: null,
        after: { i },
        ip: '',
        traceId: '',
        prevHash: prev,
      }
      const hash = await entryHash(body)
      entries.push({ ...body, hash })
      prev = hash
    }
    expect((await verifyChain(entries)).ok).toBe(true)
    entries[1] = { ...entries[1], after: { i: 99 } }
    expect(await verifyChain(entries)).toMatchObject({ ok: false, brokenAt: 2 })
  })
})

describe('Filtros antifraude de GPS', () => {
  it('rejeita precisão má, velocidade impossível e localização simulada', () => {
    const t = (m: number) => new Date(Date.UTC(2026, 9, 27, 10, m)).toISOString()
    const r = filterAndMeasure(
      [
        { lat: 38.72, lng: -9.14, recordedAt: t(0), speedKmh: null, accuracyM: 5 },
        { lat: 38.725, lng: -9.14, recordedAt: t(1), speedKmh: null, accuracyM: 5 },
        { lat: 38.73, lng: -9.14, recordedAt: t(2), speedKmh: null, accuracyM: 150 },
        { lat: 39.5, lng: -9.14, recordedAt: t(3), speedKmh: null, accuracyM: 5 },
        { lat: 38.73, lng: -9.14, recordedAt: t(4), speedKmh: null, accuracyM: 5, mock: true },
      ],
      null,
    )
    expect(r.accepted).toHaveLength(2)
    expect(r.rejected).toMatchObject({ PRECISAO_BAIXA: 1, VELOCIDADE_IMPOSSIVEL: 1, LOCALIZACAO_SIMULADA: 1 })
    expect(r.km).toBeCloseTo(0.56, 1)
  })
})

describe('Contas criadas pela administração', () => {
  const agencyNif = makeNif('51111111')
  const taken = { emails: new Set(['ana@exemplo.pt']), nifs: new Set([nifKey('AGENCY', agencyNif)]) }
  const input = (over: Partial<AccountInviteInput> = {}): AccountInviteInput => ({
    kind: 'TEAM',
    roles: ['PLATFORM_FINANCE'],
    companyName: '',
    nif: '',
    name: 'Leonor Castro',
    email: 'leonor@viamedia.pt',
    phone: '+351 913 552 804',
    ...over,
  })

  it('a equipa precisa de pelo menos um acesso, e só da administração', () => {
    expect(accountInviteErrors(input(), taken)).toEqual({})
    expect(accountInviteErrors(input({ roles: [] }), taken)).toHaveProperty('roles')
    expect(accountInviteErrors(input({ roles: ['AGENCY_ADMIN'] }), taken)).toHaveProperty('roles')
  })

  it('não repete um e-mail já usado, sem olhar a maiúsculas', () => {
    expect(accountInviteErrors(input({ email: 'ANA@exemplo.pt' }), taken)).toHaveProperty('email')
  })

  it('a marca com contrato direto não repete o NIF de uma empresa de publicidade', () => {
    const company = { companyName: 'Marca Direta, S.A.', nif: agencyNif, roles: [] }
    expect(accountInviteErrors(input({ ...company, kind: 'DIRECT_BRAND' }), taken)).toHaveProperty('nif')
    expect(accountInviteErrors(input({ ...company, kind: 'FLEET' }), taken)).toEqual({})
    expect(accountInviteErrors(input({ ...company, kind: 'FLEET', nif: '123' }), taken).nif).toBe('NIF inválido.')
  })
})

describe('Planos', () => {
  const camp = {
    id: 'c1',
    title: 'Teste',
    advertiserName: 'Marca, S.A.',
    agencyOrgId: 'a1',
    agencyName: 'Agência',
    startsOn: '2026-12-01',
    endsOn: '2027-04-30',
  }
  const plan = DEFAULT_PLANS.find((p) => p.id === 'plan-profissional')!
  let n = 0
  const nid = () => `p${++n}`

  it('cobra por carro ativo e por mês, uma vez por cada pagamento mensal', () => {
    const list = planChargesFor({ ...camp, paymentPlan: { kind: 'MONTHLY', day: 5 } }, 50, plan, nid)
    expect(list).toHaveLength(5)
    expect(list.every((c) => c.amount === 250 && c.months === 1)).toBe(true)
  })

  it('no pagamento único cobra a campanha inteira de uma vez', () => {
    const list = planChargesFor({ ...camp, paymentPlan: { kind: 'SINGLE', date: '2026-12-10' } }, 10, plan, nid)
    expect(list).toHaveLength(1)
    expect(list[0].amount).toBe(10 * 5 * list[0].months)
  })

  it('usa o preço congelado na campanha, não o do plano atual', () => {
    const list = planChargesFor({ ...camp, paymentPlan: { kind: 'MONTHLY', day: 5 }, planFeePerVehicle: 4 }, 2, plan, nid)
    expect(list[0].amount).toBe(8)
  })

  it('o plano define os pagamentos pela Via Media e o ficheiro XML', () => {
    const o = { planId: '' } as Organization
    applyPlan(
      o,
      DEFAULT_PLANS.find((p) => p.id === 'plan-basico')!,
    )
    expect([o.servicePackage, o.paymentFile]).toEqual(['PLATFORM_ONLY', false])
    applyPlan(
      o,
      DEFAULT_PLANS.find((p) => p.id === 'plan-completo')!,
    )
    expect([o.servicePackage, o.paymentFile]).toEqual(['WITH_PAYMENTS', true])
    expect(planHas(DEFAULT_PLANS[0], 'CAMPAIGNS')).toBe(true)
  })
})
