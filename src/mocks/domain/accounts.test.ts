import type { Organization, PlatformDocument, Vehicle } from '@/shared/api/types'
import { describe, expect, it } from 'vitest'
import { accountStatusOf } from './accounts'

const independent = (over: Partial<Organization> = {}) =>
  ({
    id: 'o1',
    type: 'INDEPENDENT',
    name: 'Rui Costa',
    iban: null,
    ibanProofName: null,
    ibanRequest: { iban: 'PT50000201231234567890154', proofName: '', requestedAt: '2026-12-01T10:00:00Z', status: 'PENDING' },
    approval: 'PENDING',
    ...over,
  }) as Organization

const car = { id: 'v1', ownerOrgId: 'o1', plate: 'AA-12-BC' } as Vehicle

const doc = (over: Partial<PlatformDocument>) =>
  ({
    id: 'd1',
    orgId: 'o1',
    ownerType: 'USER',
    ownerId: 'u1',
    kind: 'CARTAO_CIDADAO',
    status: 'UPLOADED',
    uploadedAt: '2026-12-02T10:00:00Z',
    ...over,
  }) as PlatformDocument

const db = (org: Organization, documents: PlatformDocument[] = []) => ({ orgs: [org], vehicles: [car], documents })

/** Simulação de GET /me/account-status (T-00.05), igual às regras da API. */
describe('accountStatusOf', () => {
  it('critério 1: independente acabado de registar tem o comprovativo, o Cartão de Cidadão e o certificado do carro', () => {
    const s = accountStatusOf(db(independent()), 'o1')
    expect(s.pending.map((r) => [r.code, r.plate])).toEqual([
      ['IBAN_PROOF', null],
      ['CITIZEN_CARD', null],
      ['VEHICLE_REGISTRATION', 'AA-12-BC'],
    ])
    expect(s.pending[2].vehicleId).toBe('v1')
  })

  it('critério 2: o que já foi enviado deixa de faltar', () => {
    const org = independent({ ibanRequest: { iban: 'PT50000201231234567890154', proofName: 'iban.pdf', requestedAt: '', status: 'PENDING' } })
    const s = accountStatusOf(db(org, [doc({})]), 'o1')
    expect(s.pending.map((r) => r.code)).toEqual(['VEHICLE_REGISTRATION'])
  })

  it('critério 3: um documento recusado volta a faltar, com o motivo', () => {
    const s = accountStatusOf(
      db(independent(), [
        doc({ status: 'REJECTED', reviewNote: 'Foto ilegível.' }),
        doc({ id: 'd2', ownerType: 'VEHICLE', ownerId: 'v1', kind: 'CERTIFICADO_MATRICULA', status: 'APPROVED' }),
      ]),
      'o1',
    )
    expect(s.pending.map((r) => [r.code, r.rejectionNote])).toEqual([
      ['IBAN_PROOF', null],
      ['CITIZEN_CARD', 'Foto ilegível.'],
    ])
  })

  it('a conta recusada traz o motivo; as outras não', () => {
    expect(accountStatusOf(db(independent({ approval: 'REJECTED', approvalNote: 'Dados incompletos.' })), 'o1').approvalNote).toBe('Dados incompletos.')
    expect(accountStatusOf(db(independent({ approvalNote: 'antigo' })), 'o1').approvalNote).toBeNull()
  })

  it('empresa: pede a certidão permanente e o documento do gerente', () => {
    const agency = { ...independent(), type: 'AGENCY', ibanRequest: null } as Organization
    expect(accountStatusOf({ orgs: [agency], vehicles: [], documents: [] }, 'o1').pending.map((r) => r.code)).toEqual(['COMPANY_CERTIFICATE', 'MANAGER_ID'])
  })
})
