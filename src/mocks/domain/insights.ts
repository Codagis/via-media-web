import type { FinanceInsights, FunnelType, SignupFunnel, SignupTrack } from '@/shared/api/types'
import { getDb, newId, nowIso, type Db } from '../db'

const round = (n: number) => Math.round(n * 100) / 100
const DAY = 86_400_000

/** Os meses de 'AAAA-MM', do mais antigo ao atual. */
function lastMonths(n: number, now: string) {
  const d = new Date(now)
  return Array.from({ length: n }, (_, i) => {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (n - 1 - i), 1))
    return x.toISOString().slice(0, 7)
  })
}

/**
 * As finanças da própria Via Media: o que entrou (o valor dos participantes que as agências pagam e as cobranças dos
 * planos), o que saiu (pagamentos aos participantes nas campanhas em que paga a Via Media) e a receita, que são as
 * cobranças dos planos: preço por carro ativo e por mês.
 */
export function financeInsights(d: Db, now = nowIso()): FinanceInsights {
  const charges = d.planCharges ?? []
  const paidFees = charges.filter((c) => c.status === 'PAID' && c.paidAt)
  const paidIn = d.receivables.filter((r) => r.leg === 'AGENCY_TO_PLATFORM' && r.status === 'PAID' && r.paidAt)
  const paidOut = d.payouts.filter((p) => p.paidBy === 'VIA_MEDIA' && p.status === 'PAID' && p.paidAt)
  const live = d.campaigns.filter((c) => !['DRAFT', 'CANCELLED'].includes(c.status) && c.quote)
  // Contratado: o que as campanhas ativas já têm em cobranças; nas que ainda não ativaram, a estimativa do orçamento.
  const feeOf = (id: string) => {
    const mine = charges.filter((c) => c.campaignId === id)
    return mine.length ? mine.reduce((s, c) => s + c.amount, 0) : (live.find((c) => c.id === id)?.quote?.platformFee ?? 0)
  }
  const contracted = live.reduce((s, c) => s + feeOf(c.id), 0)
  const earned = paidFees.reduce((s, c) => s + c.amount, 0)
  const totalIn = paidIn.reduce((s, r) => s + r.amount, 0) + earned
  const totalOut = paidOut.reduce((s, p) => s + p.amount + p.vatAmount, 0)
  return {
    contracted: round(contracted),
    earned: round(earned),
    toEarn: round(Math.max(0, contracted - earned)),
    totalIn: round(totalIn),
    totalOut: round(totalOut),
    margin: totalIn ? Math.round((earned / totalIn) * 1000) / 10 : null,
    avgFee: live.length ? round(contracted / live.length) : 0,
    monthly: lastMonths(6, now).map((month) => {
      const fees = paidFees.filter((c) => c.paidAt!.slice(0, 7) === month).reduce((s, c) => s + c.amount, 0)
      return {
        month,
        in: round(paidIn.filter((r) => r.paidAt!.slice(0, 7) === month).reduce((s, r) => s + r.amount, 0) + fees),
        out: round(paidOut.filter((p) => p.paidAt!.slice(0, 7) === month).reduce((s, p) => s + p.amount + p.vatAmount, 0)),
        revenue: round(fees),
      }
    }),
    byCampaign: live
      .map((c) => ({
        title: `${c.advertiserName.split(',')[0]} — ${c.title}`,
        fee: round(feeOf(c.id)),
        earned: round(paidFees.filter((x) => x.campaignId === c.id).reduce((s, x) => s + x.amount, 0)),
      }))
      .sort((a, b) => b.fee - a.fee)
      .slice(0, 5),
  }
}

const TYPE_OF_ORG: Record<string, FunnelType> = { FLEET: 'FLEET', INDEPENDENT: 'INDEPENDENT', AGENCY: 'AGENCY' }

/**
 * Os registos: cada um começa ao escolher o tipo de conta. Na demonstração, as contas que já existem contam como
 * registos concluídos e há alguns registos a meio (dados fictícios), para o funil ter o que mostrar.
 */
export function signupTracksOf(d: Db): SignupTrack[] {
  if (d.signupTracks) return d.signupTracks
  const base = Date.parse(nowIso())
  const tracks: SignupTrack[] = []
  for (const o of d.orgs) {
    const type = TYPE_OF_ORG[o.type]
    if (!type) continue
    tracks.push({ id: newId(), type, startedAt: o.createdAt, lastStep: 'DONE', orgId: o.id, at: o.createdAt })
  }
  const demo: [FunnelType, SignupTrack['lastStep'], string | undefined, number][] = [
    ['FLEET', 'STARTED', undefined, 3],
    ['FLEET', 'ERROR', 'IBAN e comprovativo', 2],
    ['FLEET', 'ERROR', 'Dados da empresa', 1],
    ['INDEPENDENT', 'STARTED', undefined, 4],
    ['INDEPENDENT', 'ERROR', 'Veículo', 3],
    ['INDEPENDENT', 'ERROR', 'IBAN e comprovativo', 2],
    ['AGENCY', 'STARTED', undefined, 2],
    ['AGENCY', 'ERROR', 'Dados da empresa', 1],
  ]
  let k = 0
  for (const [type, lastStep, errorGroup, n] of demo)
    for (let i = 0; i < n; i++) {
      const at = new Date(base - (2 + ((k++ * 5) % 40)) * DAY).toISOString()
      tracks.push({ id: newId(), type, startedAt: at, lastStep, errorGroup, at })
    }
  d.signupTracks = tracks
  return tracks
}

/** Regista um passo do cadastro: começou, tentou enviar com erros (em que parte) ou concluiu. */
export function trackSignup(input: { id?: string; type: FunnelType; step: SignupTrack['lastStep']; errorGroup?: string; orgId?: string }) {
  const d = getDb()
  const list = signupTracksOf(d)
  const now = nowIso()
  let t = input.id ? list.find((x) => x.id === input.id) : undefined
  if (!t) {
    t = { id: input.id || newId(), type: input.type, startedAt: now, lastStep: 'STARTED', at: now }
    list.push(t)
  }
  // Um registo concluído não volta atrás.
  if (t.lastStep !== 'DONE') {
    t.lastStep = input.step
    t.errorGroup = input.step === 'ERROR' ? input.errorGroup : undefined
    if (input.orgId) t.orgId = input.orgId
    t.at = now
  }
  return t
}

/** O funil, por tipo de conta: começaram, concluíram, enviaram documentos, foram validadas e entraram em campanha. */
export function signupFunnel(d: Db, type: FunnelType | 'ALL'): SignupFunnel {
  const tracks = signupTracksOf(d).filter((t) => type === 'ALL' || t.type === type)
  const done = tracks.filter((t) => t.lastStep === 'DONE' && t.orgId)
  const orgs = done.map((t) => d.orgs.find((o) => o.id === t.orgId)).filter((o): o is NonNullable<typeof o> => !!o)
  const withDocs = orgs.filter((o) => d.documents.some((x) => x.orgId === o.id))
  const approved = withDocs.filter((o) => o.approval === 'APPROVED')
  const inCampaign = approved.filter((o) =>
    o.type === 'AGENCY' ? d.campaigns.some((c) => c.agencyOrgId === o.id && c.status !== 'DRAFT') : d.cvs.some((cv) => cv.orgId === o.id),
  )
  const notDone = tracks.filter((t) => t.lastStep !== 'DONE')
  const groups = new Map<string, number>()
  for (const t of notDone) {
    const label = t.lastStep === 'STARTED' ? 'Escolheu o tipo de conta e saiu' : `Parou com erros: ${t.errorGroup ?? 'formulário'}`
    groups.set(label, (groups.get(label) ?? 0) + 1)
  }
  return {
    stages: [
      { label: 'Começaram o registo', count: tracks.length },
      { label: 'Concluíram o registo', count: done.length },
      { label: 'Enviaram os documentos', count: withDocs.length },
      { label: 'Conta validada', count: approved.length },
      { label: 'Entraram numa campanha', count: inCampaign.length },
    ],
    stoppedAt: [
      ...[...groups.entries()].map(([label, count]) => ({ label, count })),
      { label: 'Registou-se, mas não enviou os documentos', count: orgs.length - withDocs.length },
      { label: 'Enviou os documentos e aguarda validação', count: withDocs.filter((o) => o.approval === 'PENDING').length },
      { label: 'Validada, ainda sem campanha', count: approved.length - inCampaign.length },
    ]
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count),
  }
}
