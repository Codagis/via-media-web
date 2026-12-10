import type { AccountActivationInput, AccountInviteKind, FleetDriverSignup } from '@/shared/api/types'

/**
 * Corpo de `POST /invitations/{token}/accept` (T-00.04): o IBAN só segue com carro próprio, como pede a API.
 */
export function fleetDriverInviteRequest(f: FleetDriverSignup): FleetDriverSignup {
  const body: FleetDriverSignup = { name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), ownCar: f.ownCar }
  if (f.ownCar) body.iban = (f.iban ?? '').trim()
  return body
}

/**
 * Corpo de `POST /account-invites/{token}/accept` (T-00.04): na equipa da Via Media (`TEAM`) só seguem o nome e o
 * telefone; nas empresas seguem também o e-mail geral, a morada, o código postal, o distrito e o concelho.
 */
export function accountActivationRequest(kind: AccountInviteKind, f: AccountActivationInput): AccountActivationInput {
  const person = { name: f.name.trim(), phone: f.phone.trim() }
  if (kind === 'TEAM') return person
  return {
    ...person,
    companyEmail: (f.companyEmail ?? '').trim(),
    address: (f.address ?? '').trim(),
    postalCode: (f.postalCode ?? '').trim(),
    district: (f.district ?? '').trim(),
    municipality: (f.municipality ?? '').trim(),
  }
}
