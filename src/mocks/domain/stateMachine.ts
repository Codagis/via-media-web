import type { CampaignStatus, CampaignVehicleStatus, DocumentStatus, OfferStatus, PayoutStatus } from '@/shared/api/types'

/** Mapa de transições permitidas (seção 7). Um enum + mapa: simples e testável. */
type TransitionMap<S extends string> = Record<S, readonly S[]>

export const CAMPAIGN_VEHICLE: TransitionMap<CampaignVehicleStatus> = {
  RESERVED: ['AWAITING_CONFIRMATION', 'RELEASED', 'INCIDENT'],
  AWAITING_CONFIRMATION: ['CONFIRMED', 'RELEASED', 'INCIDENT'],
  CONFIRMED: ['FINAL_CONFIRMED', 'NO_SHOW', 'INCIDENT'],
  FINAL_CONFIRMED: ['INSTALLED', 'REJECTED_DAMAGE', 'NO_SHOW', 'INCIDENT'],
  INSTALLED: ['ACTIVE', 'INCIDENT'],
  // Sem remoção gerida na plataforma, o veículo conclui diretamente no fim da campanha.
  ACTIVE: ['REMOVED', 'COMPLETED', 'INCIDENT'],
  REMOVED: ['COMPLETED'],
  COMPLETED: [],
  RELEASED: [],
  NO_SHOW: [],
  REJECTED_DAMAGE: [],
  INCIDENT: ['ACTIVE', 'REMOVED'],
}

export const CAMPAIGN: TransitionMap<CampaignStatus> = {
  DRAFT: ['PUBLISHED', 'CANCELLED'],
  PUBLISHED: ['OPEN', 'CANCELLED'],
  OPEN: ['FILLED', 'INSTALLING', 'CANCELLED'],
  FILLED: ['OPEN', 'INSTALLING', 'CANCELLED'],
  INSTALLING: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['REMOVING'],
  REMOVING: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
}

export const OFFER: TransitionMap<OfferStatus> = {
  PLEDGED: ['ACCEPTED', 'EXPIRED', 'WITHDRAWN'],
  ACCEPTED: ['VEHICLES_ASSIGNED', 'EXPIRED', 'WITHDRAWN'],
  VEHICLES_ASSIGNED: ['WITHDRAWN'],
  EXPIRED: [],
  WITHDRAWN: [],
}

export const DOCUMENT: TransitionMap<DocumentStatus> = {
  UPLOADED: ['VERIFYING'],
  VERIFYING: ['APPROVED', 'REJECTED', 'MANUAL_REVIEW'],
  MANUAL_REVIEW: ['APPROVED', 'REJECTED'],
  APPROVED: [],
  REJECTED: [],
}

export const PAYOUT: TransitionMap<PayoutStatus> = {
  REQUESTED: ['AWAITING_INVOICE', 'REJECTED'],
  AWAITING_INVOICE: ['INVOICE_UPLOADED', 'REJECTED'],
  INVOICE_UPLOADED: ['INVOICE_VALID', 'REJECTED'],
  INVOICE_VALID: ['APPROVED', 'REJECTED'],
  APPROVED: ['PAID', 'FAILED'],
  FAILED: ['APPROVED'],
  PAID: [],
  // Recibo recusado: quem recebe envia o documento corrigido e volta a conferência.
  REJECTED: ['INVOICE_UPLOADED'],
}

export class IllegalTransitionError extends Error {
  constructor(
    readonly entity: string,
    readonly from: string,
    readonly to: string,
  ) {
    super(`Transição inválida em ${entity}: ${from} → ${to}`)
  }
}

export function canTransition<S extends string>(map: TransitionMap<S>, from: S, to: S): boolean {
  return map[from]?.includes(to) ?? false
}

/**
 * Equivalente a `UPDATE … SET status = :novo WHERE id = :id AND status = :esperado`:
 * só muda se o estado atual for o esperado; caso contrário a operação é descartada.
 */
export function transition<S extends string, T extends { status: S }>(entity: string, map: TransitionMap<S>, target: T, to: S, expected?: S): T {
  if (expected && target.status !== expected) throw new IllegalTransitionError(entity, target.status, to)
  if (!canTransition(map, target.status, to)) throw new IllegalTransitionError(entity, target.status, to)
  target.status = to
  return target
}

/** Estados em que um veículo ocupa a vaga (no_double_booking e contador da campanha). */
export const OCCUPYING: CampaignVehicleStatus[] = ['RESERVED', 'AWAITING_CONFIRMATION', 'CONFIRMED', 'FINAL_CONFIRMED', 'INSTALLED', 'ACTIVE']
