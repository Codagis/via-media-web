import type { CompanySignupInput } from '@/shared/api/types'
import { isEmail, isPostalCode, isValidNif, onlyDigits, phoneProblem } from './fields'

/**
 * Regras do cadastro público de empresa (T-00.02), as mesmas do `SignupRequest` e do `SignupService` da API,
 * com as mesmas mensagens. O ecrã confere antes de enviar; a API volta a conferir (e só ela sabe se o NIF ou os
 * e-mails já estão em uso).
 */
export function companySignupErrors(f: CompanySignupInput): Record<string, string> {
  const e: Record<string, string> = {}
  const text = (k: keyof CompanySignupInput, max: number, empty: string, long: string) => {
    const v = String(f[k] ?? '').trim()
    if (!v) e[k] = empty
    else if (v.length > max) e[k] = long
  }
  text('companyName', 200, 'Indique o nome da empresa.', 'O nome tem no máximo 200 caracteres.')
  const nif = onlyDigits(f.nif)
  if (!nif) e.nif = 'Indique o NIF.'
  else if (nif.length !== 9) e.nif = 'O NIF tem 9 algarismos.'
  else if (!isValidNif(nif)) e.nif = 'NIF inválido: confira os algarismos.'
  email(e, 'companyEmail', f.companyEmail, 'Indique o e-mail da empresa.')
  text('address', 300, 'Indique a morada.', 'A morada tem no máximo 300 caracteres.')
  if (!f.postalCode.trim()) e.postalCode = 'Indique o código postal.'
  else if (!isPostalCode(f.postalCode)) e.postalCode = 'Use o formato 1234-567.'
  text('district', 60, 'Indique o distrito.', 'O distrito tem no máximo 60 caracteres.')
  text('municipality', 80, 'Indique o concelho.', 'O concelho tem no máximo 80 caracteres.')
  text('name', 150, 'Indique o nome do responsável.', 'O nome tem no máximo 150 caracteres.')
  email(e, 'email', f.email, 'Indique o e-mail do responsável.')
  const phone = phoneProblem(f.phone)
  if (phone) e.phone = phone
  if (f.type === 'AGENCY' && !f.planId) e.planId = 'Escolha um dos planos disponíveis.'
  if (f.type !== 'AGENCY' && f.directBrand) e.directBrand = 'Só uma empresa de publicidade pode ser uma marca com contrato direto.'
  if (!f.acceptedTerms) e.acceptedTerms = 'Aceite os termos de uso e a política de privacidade para continuar.'
  return e
}

function email(e: Record<string, string>, k: string, v: string, empty: string) {
  const s = String(v ?? '').trim()
  if (!s) e[k] = empty
  else if (s.length > 254) e[k] = 'E-mail demasiado longo.'
  else if (!isEmail(s)) e[k] = 'E-mail inválido.'
}

/**
 * O pedido tal como a API o espera: textos sem espaços nas pontas, NIF só com algarismos e, fora da agência,
 * sem plano nem marca direta.
 */
export function companySignupRequest(f: CompanySignupInput): CompanySignupInput {
  const agency = f.type === 'AGENCY'
  const body: CompanySignupInput = {
    ...f,
    companyName: f.companyName.trim(),
    nif: onlyDigits(f.nif),
    companyEmail: f.companyEmail.trim(),
    address: f.address.trim(),
    postalCode: f.postalCode.trim(),
    district: f.district.trim(),
    municipality: f.municipality.trim(),
    name: f.name.trim(),
    email: f.email.trim(),
    phone: f.phone.trim(),
    directBrand: agency && f.directBrand,
    planId: agency ? f.planId : undefined,
  }
  if (!body.trackId) delete body.trackId
  if (!body.captchaToken) delete body.captchaToken
  if (!body.planId) delete body.planId
  return body
}

/** A parte do formulário com o erro, para o funil do cadastro (`errorGroup`, até 80 caracteres). */
export function signupErrorGroup(fields: string[]) {
  const has = (...k: string[]) => fields.some((f) => k.includes(f))
  if (has('companyName', 'companyEmail', 'nif', 'address', 'postalCode', 'district', 'municipality', 'directBrand', 'type')) return 'Dados da empresa'
  if (has('name', 'email', 'phone', 'vatRegime')) return 'Dados pessoais'
  if (has('planId')) return 'Plano'
  if (has('acceptedTerms')) return 'Termos'
  if (has('captchaToken')) return 'Verificação anti-bot'
  if (has('plate', 'brand', 'model', 'year', 'bodyType', 'certificate')) return 'Veículo'
  if (has('iban', 'ibanProofName')) return 'IBAN e comprovativo'
  if (has('password')) return 'Senha'
  return 'Formulário'
}
