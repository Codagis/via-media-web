import type {
  AccountInviteInput,
  AccountInviteKind,
  AccountRequirement,
  AccountRequirementCode,
  AccountStatus,
  DocumentKind,
  OrgType,
  Role,
  SignupType,
} from '@/shared/api/types'
import type { Db } from '../db'
import { isEmail, phoneProblem } from '@/shared/lib/fields'
import { isValidNif } from './fiscal'

export const TEAM_ROLES: Role[] = ['PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE']

/** Empresas que a administração pode criar: o tipo de cadastro equivalente e a organização que nasce dele. */
export const COMPANY_KIND: Record<Exclude<AccountInviteKind, 'TEAM'>, { signup: SignupType; orgType: OrgType; directBrand: boolean }> = {
  AGENCY: { signup: 'AGENCY', orgType: 'AGENCY', directBrand: false },
  DIRECT_BRAND: { signup: 'AGENCY', orgType: 'AGENCY', directBrand: true },
  FLEET: { signup: 'FLEET', orgType: 'FLEET', directBrand: false },
  INSTALLER: { signup: 'INSTALLER', orgType: 'INSTALLER_COMPANY', directBrand: false },
}

/** E-mails e NIF já usados, por contas existentes ou por convites ainda por ativar. */
export interface TakenAccounts {
  emails: Set<string>
  /** `${OrgType}:${NIF}` */
  nifs: Set<string>
}

export const nifKey = (orgType: OrgType, nif: string) => `${orgType}:${nif}`

export function accountInviteErrors(input: AccountInviteInput, taken: TakenAccounts): Record<string, string> {
  const errors: Record<string, string> = {}
  const email = input.email.trim().toLowerCase()
  if (input.name.trim().length < 2) errors.name = 'Indique o nome completo.'
  if (!isEmail(email)) errors.email = 'E-mail inválido.'
  else if (taken.emails.has(email)) errors.email = 'Já existe uma conta ou um convite com este e-mail.'
  if (phoneProblem(input.phone)) errors.phone = phoneProblem(input.phone)
  if (input.kind === 'TEAM') {
    if (!input.roles.length || input.roles.some((r) => !TEAM_ROLES.includes(r))) errors.roles = 'Escolha pelo menos um acesso.'
    return errors
  }
  const kind = COMPANY_KIND[input.kind]
  if (!kind) return { ...errors, kind: 'Escolha o tipo de conta.' }
  const nif = input.nif.replace(/\D/g, '')
  if (input.companyName.trim().length < 2) errors.companyName = 'Indique o nome da empresa.'
  if (!isValidNif(nif)) errors.nif = 'NIF inválido.'
  else if (taken.nifs.has(nifKey(kind.orgType, nif))) errors.nif = 'Já existe uma empresa ou um convite com este NIF.'
  return errors
}

/** O que cada conta tem de enviar, com o nome e a instrução (iguais aos da API). */
const REQUIREMENT: Record<AccountRequirementCode, { label: string; description: string }> = {
  IBAN: { label: 'IBAN', description: 'Indique o IBAN onde recebe os pagamentos.' },
  IBAN_PROOF: { label: 'Comprovativo do IBAN', description: 'Envie o comprovativo bancário do IBAN indicado.' },
  CITIZEN_CARD: { label: 'Cartão de Cidadão', description: 'Envie a frente e o verso do seu Cartão de Cidadão.' },
  COMPANY_CERTIFICATE: { label: 'Certidão permanente', description: 'Envie a certidão permanente da empresa.' },
  MANAGER_ID: { label: 'Documento do gerente', description: 'Envie o documento de identificação do gerente da empresa.' },
  VEHICLE_REGISTRATION: { label: 'Certificado de matrícula', description: 'Envie a frente e o verso do certificado de matrícula do veículo.' },
}

const ACCOUNT_DOCS: Partial<Record<OrgType, [AccountRequirementCode, DocumentKind][]>> = {
  AGENCY: [
    ['COMPANY_CERTIFICATE', 'CERTIDAO_PERMANENTE'],
    ['MANAGER_ID', 'ID_GERENTE'],
  ],
  ADVERTISER: [
    ['COMPANY_CERTIFICATE', 'CERTIDAO_PERMANENTE'],
    ['MANAGER_ID', 'ID_GERENTE'],
  ],
  FLEET: [
    ['COMPANY_CERTIFICATE', 'CERTIDAO_PERMANENTE'],
    ['MANAGER_ID', 'ID_GERENTE'],
  ],
  INDEPENDENT: [['CITIZEN_CARD', 'CARTAO_CIDADAO']],
}

/** GET /me/account-status: como na API, um documento recusado continua em falta e traz o motivo do último. */
export function accountStatusOf(d: Pick<Db, 'orgs' | 'documents' | 'vehicles'>, orgId: string): AccountStatus {
  const o = d.orgs.find((x) => x.id === orgId)!
  const item = (code: AccountRequirementCode, rejectionNote: string | null = null, vehicle?: { id: string; plate: string }): AccountRequirement => ({
    code,
    ...REQUIREMENT[code],
    vehicleId: vehicle?.id ?? null,
    plate: vehicle?.plate ?? null,
    rejectionNote,
  })
  const docs = d.documents.filter((x) => x.orgId === o.id)
  const lastRejected = (list: typeof docs) =>
    list.filter((x) => x.status === 'REJECTED').sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))[0]?.reviewNote ?? null
  const pending: AccountRequirement[] = []
  if (o.type === 'FLEET' || o.type === 'INDEPENDENT') {
    const request = o.ibanRequest
    if (!o.iban && request?.status !== 'PENDING') pending.push(item('IBAN', request?.status === 'REJECTED' ? (request.note ?? null) : null))
    if (request?.status === 'PENDING' && !request.proofName) pending.push(item('IBAN_PROOF'))
  }
  for (const [code, kind] of ACCOUNT_DOCS[o.type] ?? []) {
    const own = docs.filter((x) => x.kind === kind && x.ownerType !== 'VEHICLE')
    if (!own.some((x) => x.status !== 'REJECTED')) pending.push(item(code, lastRejected(own)))
  }
  for (const v of d.vehicles.filter((x) => x.ownerOrgId === o.id).sort((a, b) => a.plate.localeCompare(b.plate))) {
    const own = docs.filter((x) => x.kind === 'CERTIFICADO_MATRICULA' && x.ownerType === 'VEHICLE' && x.ownerId === v.id)
    if (!own.some((x) => x.status !== 'REJECTED')) pending.push(item('VEHICLE_REGISTRATION', lastRejected(own), v))
  }
  return { approval: o.approval, approvalNote: o.approval === 'REJECTED' ? (o.approvalNote ?? null) : null, pending }
}
