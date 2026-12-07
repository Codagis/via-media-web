import type { Campaign, CampaignVehicle, CampaignZone, Offer, Vehicle } from '@/shared/api/types'
import { NATIONAL_ZONE, zoneLabel } from '@/shared/lib/format'
import { OCCUPYING } from './stateMachine'

export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 409,
  ) {
    super(message)
  }
}

/** Período ocupado por um veículo numa campanha: da instalação à remoção. */
export function bookingPeriod(c: Pick<Campaign, 'installation' | 'removal' | 'startsOn' | 'endsOn'>): [number, number] {
  const from = Date.parse(c.installation.date || c.startsOn)
  const to = Date.parse(c.removal?.date || c.endsOn)
  return [Math.min(from, Date.parse(c.startsOn)), Math.max(to, Date.parse(c.endsOn))]
}

const overlaps = (a: [number, number], b: [number, number]) => a[0] <= b[1] && b[0] <= a[1]

/** O local da campanha em que o veículo conta: o concelho, se foi indicado, senão o distrito ou todo o país. */
export function zoneOf(vehicle: Pick<Vehicle, 'district' | 'municipality'>, campaign: Pick<Campaign, 'zones'>): CampaignZone | null {
  return (
    campaign.zones.find((z) => z.district === vehicle.district && z.municipality === vehicle.municipality) ??
    campaign.zones.find((z) => z.district === vehicle.district && !z.municipality && !(z.excluded ?? []).includes(vehicle.municipality)) ??
    campaign.zones.find((z) => z.district === NATIONAL_ZONE) ??
    null
  )
}

export function inCampaignZone(vehicle: Pick<Vehicle, 'district' | 'municipality'>, campaign: Pick<Campaign, 'zones'>): boolean {
  return !campaign.zones.length || !!zoneOf(vehicle, campaign)
}

const zoneOccupied = (campaign: Campaign, zone: CampaignZone, allCampaignVehicles: CampaignVehicle[]) =>
  allCampaignVehicles.filter((cv) => cv.campaignId === campaign.id && cv.zone === zoneLabel(zone) && OCCUPYING.includes(cv.status)).length

/** Motivo pelo qual um veículo não pode entrar na campanha, ou null se for elegível. */
export function vehicleIneligibility(vehicle: Vehicle, campaign: Campaign, allCampaigns: Campaign[], allCampaignVehicles: CampaignVehicle[]): string | null {
  if (vehicle.status !== 'ACTIVE') return 'documentação pendente'
  if (!vehicle.categories.some((c) => campaign.categories.includes(c))) return 'este carro não faz as categorias da campanha'
  if (!inCampaignZone(vehicle, campaign)) return 'fora da zona da campanha'
  const period = bookingPeriod(campaign)
  const clash = allCampaignVehicles.find((cv) => {
    if (cv.vehicleId !== vehicle.id || !OCCUPYING.includes(cv.status)) return false
    const other = allCampaigns.find((c) => c.id === cv.campaignId)
    return !!other && overlaps(period, bookingPeriod(other))
  })
  if (clash) return `já reservado em "${clash.campaignTitle}" no mesmo período`
  const zone = zoneOf(vehicle, campaign)
  if (zone && zoneOccupied(campaign, zone, allCampaignVehicles) >= zone.vehicles) return `sem vagas em ${zoneLabel(zone)}`
  return null
}

/**
 * Reserva atómica (seção 8.3): o contador só sobe se couber (update condicional) e nenhum veículo
 * pode ter períodos sobrepostos (exclusion constraint). Qualquer falha não altera nada.
 */
export function reserveVehicles(args: {
  campaign: Campaign
  offer: Offer
  vehicles: Vehicle[]
  allCampaigns: Campaign[]
  allCampaignVehicles: CampaignVehicle[]
  newId: () => string
  now: string
}): CampaignVehicle[] {
  const { campaign, offer, vehicles, allCampaigns, allCampaignVehicles, newId, now } = args
  const n = vehicles.length
  if (offer.status !== 'ACCEPTED') throw new DomainError('TERMS_NOT_ACCEPTED', 'Os termos têm de estar aceites antes de indicar as matrículas.')
  if (n < 1) throw new DomainError('EMPTY', 'Indique pelo menos uma matrícula.', 400)
  if (n > offer.vehiclesOffered) throw new DomainError('MORE_THAN_OFFERED', `A oferta foi de ${offer.vehiclesOffered} veículos; indicou ${n}.`, 400)
  if (new Set(vehicles.map((v) => v.id)).size !== n) throw new DomainError('DUPLICATE', 'Há matrículas repetidas.', 400)

  // 1) UPDATE campaign SET vehicles_confirmed = vehicles_confirmed + :n WHERE status = 'OPEN' AND vehicles_confirmed + :n <= vehicles_required
  if (campaign.status !== 'OPEN' || campaign.enrollmentClosed || campaign.vehiclesConfirmed + n > campaign.vehiclesRequired) {
    if (campaign.enrollmentClosed) throw new DomainError('ENROLLMENT_CLOSED', 'As inscrições fecharam 24 h antes da instalação.')
    const left = Math.max(0, campaign.vehiclesRequired - campaign.vehiclesConfirmed)
    throw new DomainError('NO_SLOTS_AVAILABLE', left ? `Só restam ${left} vagas nesta campanha.` : 'Esta campanha já não tem vagas.')
  }
  // 2) no_double_booking + elegibilidade
  for (const v of vehicles) {
    if (v.ownerOrgId !== offer.orgId) throw new DomainError('NOT_OWNER', `O veículo ${v.plate} não pertence a esta conta.`, 403)
    const why = vehicleIneligibility(v, campaign, allCampaigns, allCampaignVehicles)
    if (why) throw new DomainError('VEHICLE_ALREADY_BOOKED', `${v.plate}: ${why}.`)
  }
  // 3) vagas por local: 50 carros no Porto não podem ser preenchidos com carros de Lisboa
  for (const zone of campaign.zones) {
    const wanted = vehicles.filter((v) => zoneOf(v, campaign) === zone).length
    const left = zone.vehicles - zoneOccupied(campaign, zone, allCampaignVehicles)
    if (wanted > left) throw new DomainError('NO_SLOTS_AVAILABLE', `Só restam ${left} vagas em ${zoneLabel(zone)}.`)
  }

  campaign.vehiclesConfirmed += n
  campaign.version++
  return vehicles.map((v) => ({
    id: newId(),
    campaignId: campaign.id,
    campaignTitle: campaign.title,
    offerId: offer.id,
    orgId: offer.orgId,
    orgName: offer.orgName,
    vehicleId: v.id,
    plate: v.plate,
    category: v.categories.find((c) => campaign.categories.includes(c)) ?? v.categories[0],
    zone: zoneLabel(zoneOf(v, campaign) ?? { district: v.district, municipality: v.municipality }),
    vehicleLabel: `${v.brand} ${v.model}`,
    driverId: v.driverId,
    driverName: v.driverName ?? null,
    status: 'RESERVED',
    slot: { ...campaign.installation },
    t48: { sentAt: null, answeredAt: null, answer: null },
    t24: { sentAt: null, answeredAt: null, answer: null },
    damages: [],
    installedAt: null,
    removedAt: null,
    claimDeadline: null,
    kmTotal: 0,
    substituteOf: null,
    statusChangedAt: now,
  }))
}
