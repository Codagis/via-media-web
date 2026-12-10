import type { CompanySignupInput, IndependentSignupInput } from '@/shared/api/types'
import { isEmail, isPostalCode, isValidIban, isValidNif, onlyDigits, phoneProblem } from './fields'
import { manufactureYearProblem } from './vehicleList'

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

/**
 * Regras do cadastro do motorista independente (T-00.03), as mesmas do `IndependentSignupRequest`, do
 * `VehicleDataRequest` e do `IndependentSignupService` da API, com as mesmas mensagens e os mesmos nomes de campo
 * (`vehicle.plate`...). Só a API sabe se o e-mail, o NIF e a matrícula já estão em uso e se o concelho é do distrito.
 */
export function independentSignupErrors(f: IndependentSignupInput, now = new Date()): Record<string, string> {
  const e: Record<string, string> = {}
  const text = (k: string, v: string | undefined, max: number, empty: string | null, long: string) => {
    const s = String(v ?? '').trim()
    if (!s && empty) e[k] = empty
    else if (s.length > max) e[k] = long
  }
  text('name', f.name, 150, 'Indique o nome.', 'O nome tem no máximo 150 caracteres.')
  email(e, 'email', f.email, 'Indique o e-mail.')
  const phone = phoneProblem(f.phone)
  if (phone) e.phone = phone
  const nif = onlyDigits(f.nif)
  if (!nif) e.nif = 'Indique o NIF.'
  else if (nif.length !== 9) e.nif = 'O NIF tem 9 algarismos.'
  else if (!isValidNif(nif)) e.nif = 'NIF inválido: confira os algarismos.'
  else if (!'123'.includes(nif[0])) e.nif = 'Indique o seu NIF pessoal (começa por 1, 2 ou 3): o NIF de uma empresa não é aceite.'
  if (!f.vatRegime) e.vatRegime = 'Escolha o regime de IVA.'
  if (!f.iban.trim()) e.iban = 'Indique o IBAN.'
  else if (!isValidIban(f.iban)) e.iban = 'IBAN inválido: confira as letras e os algarismos.'
  const v = f.vehicle
  const plate = v.plate.replace(/[\s-]/g, '')
  if (!plate) e['vehicle.plate'] = 'Indique a matrícula.'
  else if (!/^[A-Za-z0-9]{6}$/.test(plate)) e['vehicle.plate'] = 'Matrícula inválida: use o formato AA-00-AA.'
  text('vehicle.brand', v.brand, 60, 'Indique a marca.', 'A marca tem no máximo 60 caracteres.')
  text('vehicle.model', v.model, 80, 'Indique o modelo.', 'O modelo tem no máximo 80 caracteres.')
  const year = manufactureYearProblem(v.manufactureYear, now)
  if (year) e['vehicle.manufactureYear'] = year
  if (!v.bodyType) e['vehicle.bodyType'] = 'Escolha o tipo de carroçaria.'
  text('vehicle.district', v.district, 60, 'Indique o distrito.', 'O distrito tem no máximo 60 caracteres.')
  text('vehicle.municipality', v.municipality, 80, 'Indique o concelho.', 'O concelho tem no máximo 80 caracteres.')
  text('vehicle.habitualZone', v.habitualZone, 150, null, 'A zona habitual tem no máximo 150 caracteres.')
  text('vehicle.modelRequestNote', v.modelRequestNote, 500, null, 'As observações têm no máximo 500 caracteres.')
  if (!f.acceptedTerms) e.acceptedTerms = 'Aceite os termos de uso e a política de privacidade para continuar.'
  return e
}

/**
 * O pedido do independente tal como a API o espera: textos sem espaços nas pontas, NIF só com algarismos, a
 * matrícula em maiúsculas e sem os campos opcionais vazios. A observação só segue com um modelo fora da lista.
 */
export function independentSignupRequest(f: IndependentSignupInput, modelInList: boolean): IndependentSignupInput {
  const v = f.vehicle
  const vehicle = {
    plate: v.plate.trim().toUpperCase(),
    brand: v.brand.trim(),
    model: v.model.trim(),
    manufactureYear: v.manufactureYear,
    bodyType: v.bodyType,
    district: v.district.trim(),
    municipality: v.municipality.trim(),
    habitualZone: v.habitualZone?.trim() || undefined,
    modelRequestNote: modelInList ? undefined : v.modelRequestNote?.trim() || undefined,
  }
  const body: IndependentSignupInput = {
    ...f,
    name: f.name.trim(),
    email: f.email.trim(),
    phone: f.phone.trim(),
    nif: onlyDigits(f.nif),
    iban: f.iban.trim(),
    vehicle,
  }
  if (!vehicle.habitualZone) delete vehicle.habitualZone
  if (!vehicle.modelRequestNote) delete vehicle.modelRequestNote
  if (!body.trackId) delete body.trackId
  if (!body.captchaToken) delete body.captchaToken
  return body
}

/** A parte do formulário com o erro, para o funil do cadastro (`errorGroup`, até 80 caracteres). */
export function signupErrorGroup(fields: string[], independent = false) {
  const has = (...k: string[]) => fields.some((f) => k.includes(f))
  if (fields.some((f) => f.startsWith('vehicle'))) return 'Veículo'
  // No independente não há empresa: o NIF é pessoal e o IBAN vai sem comprovativo.
  if (independent && has('name', 'email', 'phone', 'nif', 'vatRegime')) return 'Dados pessoais'
  if (independent && has('iban')) return 'IBAN'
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
