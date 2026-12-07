import type { AccountInviteInput, AccountInviteKind, OrgType, Role, SignupType } from '@/shared/api/types'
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
