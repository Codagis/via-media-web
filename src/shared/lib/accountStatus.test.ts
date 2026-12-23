import type { AccountRequirement, AccountRequirementCode, CurrentUser, Role } from '@/shared/api/types'
import { toCurrentUser, type MeResponse } from '@/shared/api/endpoints'
import { describe, expect, it } from 'vitest'
import { canResubmit, registrationSteps, requirementKey, sendPath, showsAccountNotice, showsRegistration } from './accountStatus'

const user = (approval: CurrentUser['approval'], ...roles: Role[]) => ({ approval, roles }) as CurrentUser

const item = (code: AccountRequirementCode, over: Partial<AccountRequirement> = {}): AccountRequirement => ({
  code,
  label: code,
  description: '',
  vehicleId: null,
  plate: null,
  rejectionNote: null,
  ...over,
})

const me: MeResponse = {
  id: 'u1',
  name: 'Rui Costa',
  email: 'rui@exemplo.pt',
  phone: '+351912345678',
  organizationId: 'o1',
  organizationName: 'Rui Costa',
  organizationType: 'INDEPENDENT',
  roles: ['INDEPENDENT_DRIVER'],
  approval: 'REJECTED',
  approvalNote: 'NIF não corresponde ao nome.',
  directBrand: false,
  status: 'ACTIVE',
  statusReason: null,
  termsAcceptanceRequired: true,
  mfaEnabled: false,
}

/** T-00.05: o estado da conta vem da API real (GET /api/v1/me), e não de valores fixos. */
describe('toCurrentUser', () => {
  it('usa a validação, o motivo, a marca direta e o aceite dos termos que a API devolve', () => {
    expect(toCurrentUser(me)).toMatchObject({
      approval: 'REJECTED',
      approvalNote: 'NIF não corresponde ao nome.',
      directBrand: false,
      status: 'ACTIVE',
      termsAcceptanceRequired: true,
      orgId: 'o1',
      orgName: 'Rui Costa',
    })
  })
})

describe('faixa do estado da conta', () => {
  it('aparece com a conta pendente ou recusada e some com a conta aprovada', () => {
    expect(showsAccountNotice(user('PENDING', 'AGENCY_ADMIN'))).toBe(true)
    expect(showsAccountNotice(user('REJECTED', 'FLEET_MANAGER'))).toBe(true)
    expect(showsAccountNotice(user('APPROVED', 'AGENCY_ADMIN'))).toBe(false)
  })

  it('não aparece ao motorista da frota nem ao instalador', () => {
    expect(showsAccountNotice(user('PENDING', 'FLEET_DRIVER'))).toBe(false)
    expect(showsAccountNotice(user('PENDING', 'INSTALLER'))).toBe(false)
  })

  it('critério 3: só o responsável da conta pode reenviar para análise', () => {
    for (const r of ['AGENCY_ADMIN', 'FLEET_MANAGER', 'INDEPENDENT_DRIVER', 'ADVERTISER_USER'] as Role[]) expect(canResubmit(user('REJECTED', r))).toBe(true)
    expect(canResubmit(user('REJECTED', 'AGENCY_USER'))).toBe(false)
  })

  it('leva a pessoa para onde envia o que falta', () => {
    expect(sendPath(user('PENDING', 'INDEPENDENT_DRIVER'), [item('CITIZEN_CARD')])).toBe('/driver')
    expect(sendPath(user('PENDING', 'FLEET_MANAGER'), [item('MANAGER_ID')])).toBe('/fleet/company')
    expect(sendPath(user('PENDING', 'AGENCY_ADMIN'), [item('COMPANY_CERTIFICATE')])).toBe('/agency/company')
    expect(sendPath(user('PENDING', 'FLEET_MANAGER'), [item('IBAN')])).toBe('/fleet/company')
    expect(sendPath(user('PENDING', 'FLEET_MANAGER'), [item('VEHICLE_REGISTRATION')])).toBeNull()
    expect(sendPath(user('PENDING', 'ADVERTISER_USER'), [item('COMPANY_CERTIFICATE')])).toBe('/brand/company')
    // A API só deixa o responsável da conta enviar os documentos.
    expect(sendPath(user('PENDING', 'AGENCY_USER'), [item('COMPANY_CERTIFICATE')])).toBeNull()
  })
})

/** Comentário do card T-00.05 · Front: «Complete o seu registo» do motorista independente a partir do account-status. */
describe('Complete o seu registo', () => {
  it('critério 4: aparece ao independente com a conta por aprovar e some com a conta aprovada', () => {
    expect(showsRegistration(user('PENDING', 'INDEPENDENT_DRIVER'))).toBe(true)
    expect(showsRegistration(user('REJECTED', 'INDEPENDENT_DRIVER'))).toBe(true)
    expect(showsRegistration(user('APPROVED', 'INDEPENDENT_DRIVER'))).toBe(false)
    expect(showsRegistration(user('PENDING', 'FLEET_MANAGER'))).toBe(false)
  })

  it('critério 1: um passo por item que se envia no painel, com a matrícula do veículo', () => {
    const steps = registrationSteps([
      item('IBAN'),
      item('IBAN_PROOF'),
      item('CITIZEN_CARD'),
      item('VEHICLE_REGISTRATION', { vehicleId: 'v1', plate: 'AA-12-BC' }),
      item('VEHICLE_REGISTRATION', { vehicleId: 'v2', plate: 'ZZ-99-ZZ' }),
    ])
    expect(steps.map((r) => r.code)).toEqual(['IBAN_PROOF', 'CITIZEN_CARD', 'VEHICLE_REGISTRATION', 'VEHICLE_REGISTRATION'])
    expect(new Set(steps.map(requirementKey)).size).toBe(4)
    expect(steps[2].plate).toBe('AA-12-BC')
  })
})
