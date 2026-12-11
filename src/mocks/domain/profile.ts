import type { CampaignStatus, CampaignVehicleStatus, PayoutStatus, User } from '@/shared/api/types'
import type { Db } from '../db'
import { OCCUPYING } from './stateMachine'

/** Encerrar a conta (T-01.01), na demonstração: os motivos para recusar, com as mensagens da API. */

const IN_PROGRESS: CampaignVehicleStatus[] = [...OCCUPYING, 'INCIDENT']
const RUNNING: CampaignStatus[] = ['PUBLISHED', 'OPEN', 'FILLED', 'INSTALLING', 'ACTIVE', 'REMOVING']
const SETTLED: PayoutStatus[] = ['PAID', 'REJECTED']

export const CAMPAIGNS_IN_PROGRESS = 'Tem campanhas em curso: só pode encerrar a conta depois de elas terminarem ou de desistir delas.'
export const PENDING_PAYMENTS = 'Tem pagamentos por receber ou por pagar: só pode encerrar a conta depois de ficarem resolvidos.'

/**
 * Como na API: contam as participações que a pessoa conduz e, quando é a última pessoa da conta, também os carros,
 * as campanhas e os pagamentos da organização.
 */
export function closureRefusals(d: Pick<Db, 'users' | 'cvs' | 'campaigns' | 'payouts'>, u: Pick<User, 'id' | 'orgId'>): string[] {
  const wholeOrganization = d.users.filter((x) => x.orgId === u.orgId && x.status !== 'CLOSED').length === 1
  const ownCampaigns = d.cvs.some((cv) => (cv.driverId === u.id || (wholeOrganization && cv.orgId === u.orgId)) && IN_PROGRESS.includes(cv.status))
  const orgCampaigns = wholeOrganization && d.campaigns.some((c) => (c.agencyOrgId === u.orgId || c.advertiserOrgId === u.orgId) && RUNNING.includes(c.status))
  const payments = wholeOrganization && d.payouts.some((p) => p.beneficiaryOrgId === u.orgId && !SETTLED.includes(p.status))
  return [...(ownCampaigns || orgCampaigns ? [CAMPAIGNS_IN_PROGRESS] : []), ...(payments ? [PENDING_PAYMENTS] : [])]
}
