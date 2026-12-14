import type { Campaign, PayoutRequest, User } from '@/shared/api/types'
import { describe, expect, it } from 'vitest'
import type { CvRow } from '../db'
import { CAMPAIGNS_IN_PROGRESS, closureRefusals, PENDING_PAYMENTS } from './profile'

const user = (id: string, orgId: string, over: Partial<User> = {}) => ({ id, orgId, status: 'ACTIVE', ...over }) as User
const cv = (over: Partial<CvRow>) => ({ id: 'cv1', orgId: 'o1', driverId: null, status: 'ACTIVE', ...over }) as CvRow
const campaign = (over: Partial<Campaign>) => ({ id: 'c1', agencyOrgId: 'o9', advertiserOrgId: null, status: 'ACTIVE', ...over }) as Campaign
const payout = (over: Partial<PayoutRequest>) => ({ id: 'p1', beneficiaryOrgId: 'o1', status: 'REQUESTED', ...over }) as PayoutRequest

const db = (over: { users?: User[]; cvs?: CvRow[]; campaigns?: Campaign[]; payouts?: PayoutRequest[] } = {}) => ({
  users: [user('u1', 'o1')],
  cvs: [],
  campaigns: [],
  payouts: [],
  ...over,
})

/** T-01.01 · critério 4: com campanhas em curso, o encerramento é recusado com o motivo. */
describe('closureRefusals', () => {
  it('recusa a agência com uma campanha a decorrer', () => {
    expect(closureRefusals(db({ campaigns: [campaign({ agencyOrgId: 'o1' })] }), user('u1', 'o1'))).toEqual([CAMPAIGNS_IN_PROGRESS])
  })

  it('recusa o motorista que conduz um carro numa campanha em curso', () => {
    const d = db({ users: [user('u1', 'o1'), user('u2', 'o1')], cvs: [cv({ driverId: 'u1', status: 'INSTALLED' })] })
    expect(closureRefusals(d, user('u1', 'o1'))).toEqual([CAMPAIGNS_IN_PROGRESS])
  })

  it('junta os dois motivos na última pessoa da conta com pagamentos pendentes', () => {
    const d = db({ cvs: [cv({ status: 'RESERVED' })], payouts: [payout({})] })
    expect(closureRefusals(d, user('u1', 'o1'))).toEqual([CAMPAIGNS_IN_PROGRESS, PENDING_PAYMENTS])
  })

  it('deixa encerrar com as campanhas terminadas e os pagamentos resolvidos', () => {
    const d = db({
      cvs: [cv({ status: 'COMPLETED' })],
      campaigns: [campaign({ agencyOrgId: 'o1', status: 'COMPLETED' })],
      payouts: [payout({ status: 'PAID' })],
    })
    expect(closureRefusals(d, user('u1', 'o1'))).toEqual([])
  })

  it('um membro que não é o último não responde pelos carros nem pelos pagamentos da conta', () => {
    const d = db({ users: [user('u1', 'o1'), user('u2', 'o1')], cvs: [cv({ driverId: 'u2' })], payouts: [payout({})] })
    expect(closureRefusals(d, user('u1', 'o1'))).toEqual([])
  })
})
