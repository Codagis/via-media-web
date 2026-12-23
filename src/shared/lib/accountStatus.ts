import type { AccountRequirement, AccountRequirementCode, CurrentUser, Role } from '@/shared/api/types'

/** Quem responde pela conta: só estes podem pedir nova análise depois de uma recusa (como na API). */
const ACCOUNT_HOLDERS: Role[] = ['AGENCY_ADMIN', 'FLEET_MANAGER', 'INDEPENDENT_DRIVER', 'ADVERTISER_USER']

/** Os passos de «Complete o seu registo» que o motorista independente envia na página inicial. */
const REGISTRATION_CODES: AccountRequirementCode[] = ['IBAN_PROOF', 'CITIZEN_CARD', 'VEHICLE_REGISTRATION']

/** Documentos da empresa: enviam-se na página da empresa (agência, frota ou marca), só pelo responsável da conta. */
const COMPANY_DOCS: AccountRequirementCode[] = ['COMPANY_CERTIFICATE', 'MANAGER_ID']

/** Um item por coisa em falta: o certificado de matrícula repete-se por veículo. */
export const requirementKey = (r: AccountRequirement) => `${r.code}:${r.vehicleId ?? ''}`

export const requirementLabel = (r: AccountRequirement) => (r.plate ? `${r.label} (${r.plate})` : r.label)

/**
 * A faixa do estado da conta aparece a quem ainda não tem a conta aprovada. O motorista cadastrado pela frota e o
 * instalador não dependem da ativação da Via Media (reunião de 09/11): quem trata deles é o gestor da frota ou quem os
 * cadastrou.
 */
export const showsAccountNotice = (me: CurrentUser | undefined): me is CurrentUser =>
  !!me && me.approval !== 'APPROVED' && !me.roles.includes('FLEET_DRIVER') && !me.roles.includes('INSTALLER')

export const canResubmit = (me: CurrentUser) => me.roles.some((r) => ACCOUNT_HOLDERS.includes(r))

/** O painel «Complete o seu registo»: motorista independente com a conta ainda não aprovada. */
export const showsRegistration = (me: CurrentUser | undefined) => !!me && me.roles.includes('INDEPENDENT_DRIVER') && me.approval !== 'APPROVED'

/** O que o motorista independente envia no painel, pela ordem da API. */
export const registrationSteps = (pending: AccountRequirement[]) => pending.filter((r) => REGISTRATION_CODES.includes(r.code))

/** Onde a pessoa envia o que falta, quando há uma página para isso. */
export function sendPath(me: CurrentUser, pending: AccountRequirement[]): string | null {
  if (me.roles.includes('INDEPENDENT_DRIVER')) return '/driver'
  // O IBAN só se pede à frota, na mesma página.
  if (me.roles.includes('FLEET_MANAGER') && pending.some((r) => r.code === 'IBAN' || COMPANY_DOCS.includes(r.code))) return '/fleet/company'
  if (!pending.some((r) => COMPANY_DOCS.includes(r.code))) return null
  if (me.roles.includes('AGENCY_ADMIN')) return '/agency/company'
  if (me.roles.includes('ADVERTISER_USER')) return '/brand/company'
  return null
}
