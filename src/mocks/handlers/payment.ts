import { HttpResponse } from 'msw'
import type {
  AgencyPayments,
  DirectPayLine,
  IssueKind,
  IssueMessage,
  IssueSide,
  IssueStatus,
  PaymentBatch,
  PaymentCampaign,
  PaymentIssue,
  PaymentIssueDetail,
  PaymentIssueRow,
  PaymentProof,
  PayoutRequest,
  Receivable,
  PayoutStatus,
  User,
} from '@/shared/api/types'
import { audit, getDb, newId, notify, nowIso, nowMs, org, platformUsers, usersOfOrg } from '../db'
import { isValidIban } from '../domain/fiscal'
import { installmentAmount, installmentDates, installmentPeriod, payoutEligibility, vatOf } from '../domain/payout'
import { canTransition, PAYOUT } from '../domain/stateMachine'
import { toCsv, toSepaXml } from '../domain/sepa'
import { uploadIdFor, uploadNameFor } from '@/shared/lib/fileStore'
import { badRequest, conflict, find, forbidden, hasRole, notFound, pageOf, Problem, Raw, requireRoles, round2, route } from './http'
import { driverPayments } from './fleet'

const DAY = 86_400_000

function move(p: PayoutRequest, to: PayoutStatus, by: string, note?: string) {
  if (!canTransition(PAYOUT, p.status, to)) throw conflict(`O pedido está em ${p.status} e não pode passar a ${to}.`, 'ILLEGAL_TRANSITION')
  p.status = to
  p.history.push({ at: nowIso(), status: to, by, note })
}

/** A Via Media só paga a prestação depois de a empresa de publicidade lhe pagar essa mesma prestação. */
const fundsReceived = (campaignId: string, installment: number) =>
  getDb().receivables.some(
    (r) => r.campaignId === campaignId && r.leg === 'AGENCY_TO_PLATFORM' && r.status === 'PAID' && (r.installment ?? installment) === installment,
  )

const gross = (p: PayoutRequest) => round2(p.amount + p.vatAmount)

/** Recibo aceite e fundos recebidos da empresa de publicidade: segue para o lote. */
function autoApprove(p: PayoutRequest) {
  p.fundsReceived = fundsReceived(p.campaignId, p.installment)
  if (p.status === 'INVOICE_VALID' && p.fundsReceived && p.iban && isValidIban(p.iban))
    move(p, 'APPROVED', 'Regra automática', 'Recibo aceite e fundos recebidos')
}

const beneficiaryUsers = (p: PayoutRequest) => usersOfOrg(p.beneficiaryOrgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER'])

/** A campanha em Pagamentos › A receber de quem recebe (frota ou independente). */
const receiveLink = (p: PayoutRequest, tab?: 'received') =>
  `${p.beneficiaryType === 'FLEET' ? '/fleet/payments/receive' : '/driver/payments'}/${p.campaignId}${tab ? `?tab=${tab}` : ''}`

const payerOf = (c: { paymentBy: string; agencyName: string }) => (c.paymentBy === 'AGENCY' ? c.agencyName : 'Via Media, Lda.')

/**
 * Quem paga recusa o recibo e indica o motivo: abre-se logo uma conversa em Problemas com quem o enviou, que responde
 * ali e reenvia o documento corrigido. Se o recibo corrigido também for recusado, a conversa continua a mesma.
 */
function rejectPayout(p: PayoutRequest, by: string, note: string | undefined, now: string) {
  if (!note) throw badRequest('Indique o motivo da recusa.')
  move(p, 'REJECTED', by, note)
  p.rejectionReason = note
  const side: IssueSide = 'PAYER'
  if (!p.issue || p.issue.resolvedAt)
    p.issue = {
      kind: 'PAYOUT',
      targetId: p.id,
      reason: 'RECEIPT_REJECTED',
      note,
      at: now,
      byName: by,
      openedBy: side,
      resolvedAt: null,
      resolvedBy: null,
      escalatedAt: null,
      escalatedBy: null,
      messages: [],
    }
  pushMessage(p.issue, {
    at: now,
    byName: by,
    side,
    text: `Recusou ${p.invoice?.fileName ? `o recibo ${p.invoice.fileName}` : 'o recibo'}.`,
    event: 'REJECTED',
  })
  pushMessage(p.issue, { at: now, byName: by, side, text: `Motivo: ${note}` })
  const t = issueInfo('PAYOUT', p.id)
  notifyIssue(t.receiverUsers, t, 'Recibo recusado', `${p.campaignTitle}: ${note}. Responda na conversa e envie o recibo corrigido.`, now)
}

/** O recibo corrigido foi aceite: a conversa da recusa fica resolvida. */
function closeRejection(p: PayoutRequest, by: string, now: string) {
  const i = p.issue
  if (!i || i.resolvedAt || i.reason !== 'RECEIPT_REJECTED') return
  i.resolvedAt = now
  i.resolvedBy = by
  pushMessage(i, { at: now, byName: by, side: 'PAYER', text: 'Aceitou o recibo corrigido.', event: 'RESOLVED' })
  const t = issueInfo('PAYOUT', p.id)
  notifyIssue(t.receiverUsers, t, 'Recibo aceite', `${p.campaignTitle}: o recibo corrigido foi aceite.`, now)
}

/** A empresa de publicidade paga o recibo que conferiu: quem recebe é avisado. */
function payByAgency(p: PayoutRequest, by: string, now: string) {
  if (p.status === 'INVOICE_VALID') move(p, 'APPROVED', by, 'Pagamento autorizado pela empresa de publicidade')
  move(p, 'PAID', by, 'Pago pela empresa de publicidade')
  p.paidAt = now
  notify(beneficiaryUsers(p), 'Pagamento efetuado', `${gross(p).toFixed(2)} € pagos por ${p.payerName} (${p.campaignTitle}).`, receiveLink(p, 'received'))
}

/** O que a empresa pode pagar agora: prestações à Via Media em aberto e recibos que ela já conferiu. */
function agencyPayables(orgId: string, ids: string[]) {
  if (!ids.length) throw badRequest('Selecione pelo menos um pagamento.')
  const d = getDb()
  const mine = new Set(d.campaigns.filter((c) => c.agencyOrgId === orgId).map((c) => c.id))
  return [...new Set(ids)].map((id) => {
    const r = d.receivables.find((x) => x.id === id && x.leg === 'AGENCY_TO_PLATFORM' && mine.has(x.campaignId))
    if (r) {
      if (r.status === 'PAID' || r.declaredPaidAt) throw conflict(`${r.campaignTitle}: esta prestação já foi paga.`)
      return { kind: 'PLATFORM' as const, r }
    }
    const p = d.payouts.find((x) => x.id === id && x.paidBy === 'AGENCY' && mine.has(x.campaignId))
    if (!p) throw forbidden()
    if (!['INVOICE_VALID', 'APPROVED'].includes(p.status)) throw conflict(`${p.beneficiaryName}: o recibo não está conferido ou já foi pago.`)
    return { kind: 'PAYOUT' as const, p }
  })
}

/**
 * A prestação que a agência pagou à Via Media fica logo recebida: a Via Media não confirma. Se o dinheiro não entrar,
 * reporta um problema em Recebidos. Os recibos dessa prestação que a Via Media paga ficam prontos a pagar.
 */
function receiveFromAgency(r: Receivable, now: string, proofName?: string) {
  const d = getDb()
  r.declaredPaidAt = now
  r.status = 'PAID'
  r.paidAt = now
  if (proofName) {
    r.declaredProofName = proofName
    r.proofName = proofName
  }
  for (const p of d.payouts.filter((x) => x.campaignId === r.campaignId && x.paidBy === 'VIA_MEDIA' && x.installment === (r.installment ?? x.installment)))
    autoApprove(p)
}

/** A agência dá baixa: recibos conferidos ficam pagos (quem recebe é avisado); prestações à Via Media ficam recebidas. */
function payAgencyList(list: ReturnType<typeof agencyPayables>, by: string, now: string, proofName?: string) {
  const platform = list.flatMap((x) => (x.kind === 'PLATFORM' ? [x.r] : []))
  for (const x of list) {
    if (x.kind === 'PAYOUT') payByAgency(x.p, by, now)
    else receiveFromAgency(x.r, now, proofName)
  }
  if (platform.length)
    notify(
      platformUsers('PLATFORM_FINANCE'),
      'Pagamento recebido',
      platform.length === 1
        ? `${platform[0].fromName} pagou ${platform[0].amount.toFixed(2)} € (${platform[0].campaignTitle}). Se o valor não entrou, reporte em Recebidos.`
        : `${platform[0].fromName} pagou ${platform.length} prestações (${round2(platform.reduce((s, r) => s + r.amount, 0)).toFixed(2)} €). Se o valor não entrou, reporte em Recebidos.`,
      new Set(platform.map((r) => r.campaignId)).size === 1 ? `/admin/payments/receive/${platform[0].campaignId}?tab=received` : '/admin/payments/receive',
    )
}

/** A Via Media dá baixa de um lote: cada pagamento fica pago e quem recebe é avisado. */
function payBatch(b: PaymentBatch, by: string, now: string) {
  const d = getDb()
  b.status = 'PAID'
  b.paidAt = now
  for (const it of b.items) {
    const p = find(d.payouts, it.payoutId)
    if (p.status === 'PAID') continue
    move(p, 'PAID', by, `Lote ${b.reference}`)
    p.paidAt = now
    notify(
      beneficiaryUsers(p),
      'Pagamento efetuado',
      `${it.amount.toFixed(2)} € transferidos para ${it.iban.slice(0, 4)}…${it.iban.slice(-4)} (${p.campaignTitle}).`,
      receiveLink(p, 'received'),
    )
  }
}

function visiblePayouts(user: User): PayoutRequest[] {
  const d = getDb()
  // Campanhas pagas pela empresa de publicidade não passam pela Via Media.
  if (hasRole(user, 'PLATFORM_FINANCE', 'PLATFORM_ADMIN')) return d.payouts.filter((p) => p.paidBy === 'VIA_MEDIA')
  if (hasRole(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER')) return d.payouts.filter((p) => p.beneficiaryOrgId === user.orgId)
  throw forbidden()
}

const requireFinance = (u: User) => requireRoles(u, 'PLATFORM_FINANCE')

const PAYABLE = ['INSTALLED', 'ACTIVE', 'REMOVED', 'COMPLETED', 'INCIDENT']

/** Numa campanha paga pela empresa: quem recebe, com nome, IBAN, valor e data. Independente por carro; frota em conjunto. */
function directPayLines(campaignId: string): DirectPayLine[] {
  const d = getDb()
  const c = find(d.campaigns, campaignId)
  const rows = d.cvs.filter((cv) => cv.campaignId === c.id && PAYABLE.includes(cv.status))
  const dates = installmentDates(c)
  return [...new Set(rows.map((cv) => cv.orgId))].map((orgId) => {
    const o = org(orgId)
    const vehicles = rows.filter((cv) => cv.orgId === orgId).length
    const requests = d.payouts.filter((p) => p.campaignId === c.id && p.beneficiaryOrgId === orgId).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
    const taken = new Set(requests.filter((p) => p.status !== 'REJECTED').map((p) => p.installment))
    const net = round2(installmentAmount(c) * vehicles)
    return {
      orgId,
      name: o.name,
      type: o.type,
      iban: o.iban,
      vehicles,
      amountPerMonth: net,
      vatAmount: vatOf(net, o),
      nextPaymentOn: dates.find((_, i) => !taken.has(i + 1)) ?? null,
      request: requests.find((p) => ['INVOICE_UPLOADED', 'INVOICE_VALID'].includes(p.status)) ?? null,
    }
  })
}

/** Todas as prestações pedidas e pagas a quem participa. As recusadas não contam: voltam a ser pedidas. */
/** Pago e sem problema por resolver: um problema reportado volta a pôr a campanha em curso. */
const settled = (x: { status: string; issue?: { resolvedAt?: string | null } | null }) => x.status === 'PAID' && (!x.issue || !!x.issue.resolvedAt)

function payoutsDone(campaignId: string) {
  const lines = directPayLines(campaignId)
  return (
    lines.length > 0 &&
    lines.every((l) => !l.nextPaymentOn) &&
    getDb()
      .payouts.filter((p) => p.campaignId === campaignId && p.status !== 'REJECTED')
      .every(settled)
  )
}

/** Todas as prestações de um lado (marca → empresa, ou empresa → Via Media) já recebidas. */
function legsDone(campaignId: string, leg: 'BRAND_TO_AGENCY' | 'AGENCY_TO_PLATFORM') {
  const legs = getDb().receivables.filter((r) => r.campaignId === campaignId && r.leg === leg)
  return legs.length > 0 && legs.every(settled)
}

const titleOf = (c: { advertiserName: string; title: string }) => `${c.advertiserName.split(',')[0]} — ${c.title}`

/**
 * Um pagamento já pago e os dois lados dele: quem recebeu (reporta o problema) e quem pagou.
 *  - PAYOUT: participante ← Via Media ou agência;
 *  - RECEIVABLE da marca: agência ← marca; RECEIVABLE da agência: Via Media ← agência.
 * Cada problema é uma conversa entre os dois. Em último caso, qualquer um pede ajuda à Via Media, que entra na
 * conversa e decide. Quem reportou, quem pagou (ou a Via Media, quando lhe pedem ajuda) o dá por resolvido.
 */
/** Um lado do pagamento: uma empresa (só com certos papéis, se indicado), uma pessoa, ou a Via Media. */
type Party = { orgId: string; roles?: string[] } | { userId: string } | 'PLATFORM'
type IssueItem = { id: string; status: string; issue?: PaymentIssue | null }

interface IssueInfo {
  kind: IssueKind
  audit: string
  item: IssueItem
  campaignId: string
  campaignTitle: string
  title: string
  amount: number
  receiver: Party
  payer: Party
  receiverName: string
  payerName: string
  receiverUsers: string[]
  payerUsers: string[]
}

const PLATFORM_ISSUE_ROLES = ['PLATFORM_FINANCE', 'PLATFORM_ADMIN'] as const
const platformIssueUsers = () => [...platformUsers('PLATFORM_FINANCE'), ...platformUsers('PLATFORM_ADMIN')]
const inParty = (user: User, p: Party) =>
  p === 'PLATFORM'
    ? hasRole(user, ...PLATFORM_ISSUE_ROLES)
    : 'userId' in p
      ? user.id === p.userId
      : user.orgId === p.orgId && (!p.roles || p.roles.some((r) => (user.roles as string[]).includes(r)))

/** O repasse (frota → motorista) com esta chave, e a frota que o paga. */
function findRepasse(key: string) {
  for (const o of getDb().orgs.filter((x) => x.type === 'FLEET')) {
    const x = driverPayments(o.id).find((p) => p.key === key)
    if (x) return { x, fleetOrgId: o.id }
  }
  throw badRequest('Repasse não encontrado.')
}

function issueInfo(kind: string, id: string): IssueInfo {
  const d = getDb()
  if (kind === 'PAYOUT') {
    const p = find(d.payouts, id, 'Pagamento')
    const c = find(d.campaigns, p.campaignId)
    const byAgency = p.paidBy === 'AGENCY'
    return {
      kind: 'PAYOUT',
      audit: 'payout_request',
      item: p,
      campaignId: c.id,
      campaignTitle: p.campaignTitle,
      title: `Prestação ${p.installment}`,
      amount: gross(p),
      receiver: { orgId: p.beneficiaryOrgId },
      payer: byAgency ? { orgId: c.agencyOrgId } : 'PLATFORM',
      receiverName: p.beneficiaryName,
      payerName: p.payerName,
      receiverUsers: beneficiaryUsers(p),
      payerUsers: byAgency ? usersOfOrg(c.agencyOrgId) : platformIssueUsers(),
    }
  }
  if (kind === 'REPASSE') {
    // O repasse não é um registo próprio: o problema fica guardado pela chave do repasse.
    const { x, fleetOrgId } = findRepasse(id)
    const managers = usersOfOrg(fleetOrgId).filter((u) => (d.users.find((k) => k.id === u)?.roles as string[] | undefined)?.includes('FLEET_MANAGER'))
    const item: IssueItem = {
      id,
      status: x.paidAt ? 'PAID' : 'PENDING',
      get issue() {
        return getDb().repasseIssues?.[id] ?? null
      },
      set issue(v) {
        const all = (getDb().repasseIssues ??= {})
        if (v) all[id] = v
      },
    }
    const month = new Date(`${x.month}-01T12:00:00Z`).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })
    return {
      kind: 'REPASSE',
      audit: 'driver_payment',
      item,
      campaignId: x.campaignId,
      campaignTitle: x.campaignTitle,
      title: `Repasse de ${month}`,
      amount: x.amount ?? 0,
      receiver: { userId: x.driverId },
      payer: { orgId: fleetOrgId, roles: ['FLEET_MANAGER'] },
      receiverName: x.driverName,
      payerName: org(fleetOrgId).name,
      receiverUsers: [x.driverId],
      payerUsers: managers,
    }
  }
  if (kind !== 'RECEIVABLE') throw badRequest('Tipo de pagamento inválido.')
  const r = find(d.receivables, id, 'Pagamento')
  const c = find(d.campaigns, r.campaignId)
  const brandLeg = r.leg === 'BRAND_TO_AGENCY'
  return {
    kind: 'RECEIVABLE',
    audit: 'receivable',
    item: r,
    campaignId: c.id,
    campaignTitle: r.campaignTitle,
    title: brandLeg ? 'Pagamento da marca' : 'Prestação à Via Media',
    amount: r.amount,
    receiver: brandLeg ? { orgId: c.agencyOrgId } : 'PLATFORM',
    payer: brandLeg ? { orgId: c.advertiserOrgId ?? '' } : { orgId: c.agencyOrgId },
    receiverName: r.toName,
    payerName: r.fromName,
    receiverUsers: brandLeg ? usersOfOrg(c.agencyOrgId) : platformIssueUsers(),
    payerUsers: brandLeg ? (c.advertiserOrgId ? usersOfOrg(c.advertiserOrgId) : []) : usersOfOrg(c.agencyOrgId),
  }
}

/** O lado do utilizador no problema: quem reportou, quem pagou, ou a Via Media chamada a ajudar. */
function sideOf(user: User, t: IssueInfo): IssueSide | null {
  if (inParty(user, t.receiver)) return 'REPORTER'
  if (inParty(user, t.payer)) return 'PAYER'
  if (t.item.issue?.escalatedAt && hasRole(user, ...PLATFORM_ISSUE_ROLES)) return 'PLATFORM'
  return null
}

/** A área da app de cada utilizador, para o link da conversa nos avisos. */
function areaOf(userId: string) {
  const u = getDb().users.find((x) => x.id === userId)
  if (!u) return '/'
  if (hasRole(u, 'PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE')) return '/admin'
  if (hasRole(u, 'AGENCY_ADMIN', 'AGENCY_USER')) return '/agency'
  if (hasRole(u, 'ADVERTISER_USER')) return '/brand'
  if (hasRole(u, 'FLEET_MANAGER')) return '/fleet'
  return '/driver'
}

/** Avisa cada pessoa com o link da conversa na área dela. */
function notifyIssue(users: string[], t: IssueInfo, title: string, body: string, now: string) {
  for (const u of new Set(users)) notify([u], title, body, `${areaOf(u)}/problems/${t.kind}/${t.item.id}`, now)
}

function issueStatus(i: PaymentIssue): IssueStatus {
  if (i.resolvedAt) return 'RESOLVED'
  if (i.escalatedAt) return 'ESCALATED'
  const opener = i.openedBy ?? 'REPORTER'
  if ((i.messages ?? []).some((m) => m.side !== opener)) return 'ANSWERED'
  return 'OPEN'
}

/** A linha de Problemas como a API a devolve (PaymentIssueDto): plana, sem as mensagens nem o link do pagamento. */
function issueRow(user: User, t: IssueInfo): PaymentIssueRow {
  const issue = t.item.issue!
  const me = sideOf(user, t)!
  const msgs = issue.messages ?? []
  const escalated = msgs.find((m) => m.event === 'ESCALATED')
  return {
    issueId: `${t.kind}-${t.item.id}`,
    kind: t.kind,
    id: t.item.id,
    campaignId: t.campaignId,
    campaignTitle: t.campaignTitle,
    title: t.title,
    amount: t.amount,
    receiverName: t.receiverName,
    payerName: t.payerName,
    me,
    platformIsParty: t.receiver === 'PLATFORM' || t.payer === 'PLATFORM',
    status: issueStatus(issue),
    targetStatus: t.item.status,
    reason: issue.reason,
    note: issue.note ?? null,
    openedBy: issue.openedBy ?? 'REPORTER',
    openedByName: issue.byName,
    openedAt: issue.at,
    escalatedAt: issue.escalatedAt ?? null,
    escalatedByName: issue.escalatedBy ?? escalated?.byName ?? null,
    resolvedAt: issue.resolvedAt ?? null,
    resolvedByName: issue.resolvedBy ?? null,
    resolutionNote: issue.resolutionNote ?? null,
    lastAt: msgs.length ? msgs[msgs.length - 1].at : issue.at,
  }
}

/** O problema aberto na conversa, como a API o devolve (PaymentIssueDetailDto): a linha e as mensagens à parte. */
function issueDetail(user: User, t: IssueInfo): PaymentIssueDetail {
  return {
    issue: issueRow(user, t),
    messages: (t.item.issue!.messages ?? []).map((m) => ({
      id: m.id,
      at: m.at,
      byName: m.byName,
      side: m.side,
      // Como na API: uma mensagem só com o ficheiro aparece com este texto.
      text: m.text || (m.fileId || m.attachmentName ? 'Enviou um anexo.' : ''),
      fileId: m.fileId ?? null,
      event: m.event ?? null,
    })),
  }
}

/** Regra de negócio não cumprida (422), com o campo em causa, como a API. */
const issueRule = (field: string, detail: string) => new Problem(422, 'Regra de negócio não cumprida', detail, 'domain_rule_violation', { [field]: detail })

const issueNotFound = () => notFound('Problema')

/** Todos os pagamentos com problema que o utilizador pode ver. */
function visibleIssues(user: User) {
  const d = getDb()
  const all = [
    ...d.payouts.filter((p) => p.issue).map((p) => issueInfo('PAYOUT', p.id)),
    ...d.receivables.filter((r) => r.issue).map((r) => issueInfo('RECEIVABLE', r.id)),
    ...Object.keys(d.repasseIssues ?? {}).map((k) => issueInfo('REPASSE', k)),
  ]
  return all.filter((t) => sideOf(user, t))
}

const pushMessage = (i: PaymentIssue, m: Omit<IssueMessage, 'id'>) => {
  i.messages = [...(i.messages ?? []), { id: newId(), ...m }]
}

export const paymentHandlers = [
  route.get('/payout-requests', ({ user }) =>
    visiblePayouts(user)
      .map((p) => ({ ...p, fundsReceived: p.paidBy === 'AGENCY' || fundsReceived(p.campaignId, p.installment) }))
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)),
  ),

  /**
   * Todos os comprovativos de pagamento num só sítio: marca → agência, agência → Via Media (anexados por quem pagou),
   * Via Media → participantes (por lote do XML ou à parte) e agência → participantes.
   */
  route.get('/admin/payment-proofs', ({ user }): PaymentProof[] => {
    requireRoles(user, 'PLATFORM_FINANCE', 'PLATFORM_ADMIN')
    const d = getDb()
    const title = (id: string) => d.campaigns.find((c) => c.id === id)?.title ?? ''
    const out: PaymentProof[] = []
    for (const r of d.receivables) {
      const paidAt = r.paidAt ?? r.declaredPaidAt
      if (!paidAt) continue
      out.push({
        id: `r:${r.id}`,
        flow: r.leg,
        sourceId: r.id,
        campaignIds: [r.campaignId],
        campaignTitle: r.campaignTitle,
        installment: r.installment ?? null,
        fromName: r.fromName,
        toName: r.toName,
        amount: r.amount,
        paidAt,
        fileName: r.proofName ?? r.declaredProofName ?? null,
      })
    }
    for (const b of d.batches) {
      if (b.status !== 'PAID' || !b.paidAt) continue
      const ids = [...new Set(b.items.map((i) => d.payouts.find((p) => p.id === i.payoutId)?.campaignId).filter((x): x is string => !!x))]
      out.push({
        id: `b:${b.id}`,
        flow: 'PLATFORM_BATCH',
        sourceId: b.id,
        campaignIds: ids,
        campaignTitle: ids.map(title).join(', '),
        installment: null,
        fromName: 'Via Media, Lda.',
        toName: b.items.length === 1 ? b.items[0].beneficiaryName : `${b.items.length} participantes`,
        amount: b.total,
        paidAt: b.paidAt,
        fileName: b.proofName ?? null,
        items: b.items.length,
        reference: b.reference,
      })
    }
    for (const p of d.payouts) {
      if (p.status !== 'PAID' || !p.paidAt || (p.paidBy === 'VIA_MEDIA' && p.batchId)) continue
      out.push({
        id: `p:${p.id}`,
        flow: p.paidBy === 'AGENCY' ? 'AGENCY_TO_PARTICIPANT' : 'PLATFORM_SINGLE',
        sourceId: p.id,
        campaignIds: [p.campaignId],
        campaignTitle: p.campaignTitle,
        installment: p.installment,
        fromName: p.payerName,
        toName: p.beneficiaryName,
        amount: round2(p.amount + p.vatAmount),
        paidAt: p.paidAt,
        fileName: p.paidProofName ?? null,
      })
    }
    return out.sort((a, b) => b.paidAt.localeCompare(a.paidAt))
  }),

  /** O comprovativo do banco de um lote pago pelo XML: a Via Media anexa-o depois das transferências. */
  route.post('/finance/batches/:id/proof', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_FINANCE', 'PLATFORM_ADMIN')
    const b = find(getDb().batches, params.id, 'Lote')
    const proofName = String(body?.proofName ?? '').trim()
    if (!proofName) throw badRequest('Verifique os campos.', { proofName: 'Anexe o comprovativo do banco.' })
    const before = b.proofName ?? null
    b.proofName = proofName
    audit(user.name, 'batch.proof', `payment_batch/${b.id}`, { proofName: before }, { proofName })
    return b
  }),

  /** Todos os recibos enviados, também os das campanhas em que paga a agência: só para consultar e exportar. */
  route.get('/admin/receipts', ({ user }) => {
    requireRoles(user, 'PLATFORM_FINANCE', 'PLATFORM_ADMIN')
    return getDb()
      .payouts.filter((p) => p.invoice)
      .map((p) => ({ ...p, fundsReceived: p.paidBy === 'AGENCY' || fundsReceived(p.campaignId, p.installment) }))
  }),

  route.get('/payout-requests/eligibility', ({ user, now }) => {
    requireRoles(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER')
    const d = getDb()
    const o = org(user.orgId)
    const campaignIds = new Set(d.cvs.filter((cv) => cv.orgId === o.id && cv.installedAt).map((cv) => cv.campaignId))
    return (
      [...campaignIds]
        .map((id) => d.campaigns.find((c) => c.id === id)!)
        .map((c) => payoutEligibility({ org: o, campaign: c, campaignVehicles: d.cvs, previous: d.payouts, now }))
        // Campanha concluída com todas as prestações pedidas sai da lista.
        .filter((e) => e.installment !== null || d.campaigns.find((c) => c.id === e.campaignId)?.status !== 'COMPLETED')
    )
  }),

  /** As campanhas em que a frota ou o independente recebe. Concluída: pediu todas as prestações e recebeu todas. */
  route.get('/payout-requests/campaigns', ({ user, now }) => {
    requireRoles(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER')
    const d = getDb()
    const o = org(user.orgId)
    const ids = new Set([
      ...d.cvs.filter((cv) => cv.orgId === o.id && cv.installedAt).map((cv) => cv.campaignId),
      ...d.payouts.filter((p) => p.beneficiaryOrgId === o.id).map((p) => p.campaignId),
    ])
    return [...ids].flatMap((id): PaymentCampaign[] => {
      const c = d.campaigns.find((x) => x.id === id)
      if (!c) return []
      const mine = d.payouts.filter((p) => p.campaignId === c.id && p.beneficiaryOrgId === o.id && p.status !== 'REJECTED')
      const left = payoutEligibility({ org: o, campaign: c, campaignVehicles: d.cvs, previous: d.payouts, now }).installment
      return [
        {
          campaignId: c.id,
          title: titleOf(c),
          paymentBy: c.paymentBy,
          payerName: payerOf(c),
          agencyName: c.agencyName,
          receiveDone: left === null && mine.length > 0 && mine.every(settled),
          payDone: false,
        },
      ]
    })
  }),

  /** Pedir pagamento é carregar o recibo verde ou a fatura-recibo daquela campanha. */
  route.post('/payout-requests', ({ user, body, now }) => {
    requireRoles(user, 'FLEET_MANAGER', 'INDEPENDENT_DRIVER')
    const d = getDb()
    const o = org(user.orgId)
    const c = find(d.campaigns, body.campaignId, 'Campanha')
    if (!/\.(pdf|jpe?g|png|heic|heif)$/i.test(body.fileName ?? '')) throw badRequest('Anexe o PDF ou a fotografia do documento.')
    const el = payoutEligibility({ org: o, campaign: c, campaignVehicles: d.cvs, previous: d.payouts, now })
    if (!el.eligible) throw conflict(el.reasons.join(' '), 'PAYOUT_NOT_ALLOWED')
    const period = installmentPeriod(c, el.installment!)
    const docType = o.type === 'FLEET' ? 'FATURA_RECIBO' : 'RECIBO_VERDE'
    const byAgency = c.paymentBy === 'AGENCY'
    const toCheck = (p: PayoutRequest) =>
      notify(
        byAgency ? usersOfOrg(c.agencyOrgId) : platformUsers('PLATFORM_FINANCE'),
        'Recibo para conferir',
        `${o.name}: ${docType === 'RECIBO_VERDE' ? 'recibo verde' : 'fatura-recibo'} de ${gross(p).toFixed(2)} € (${p.campaignTitle}, prestação ${p.installment}).`,
        `${byAgency ? '/agency/payments/pay' : '/admin/payments/pay'}/${c.id}`,
      )
    // Recibo recusado nesta prestação: o documento corrigido segue no mesmo pedido, e a conversa da recusa continua.
    const again = d.payouts.find((x) => x.campaignId === c.id && x.beneficiaryOrgId === o.id && x.installment === el.installment && x.status === 'REJECTED')
    if (again) {
      again.invoice = {
        docType,
        fileName: body.fileName,
        fileId: uploadIdFor(body.fileName),
        amount: round2(el.estimatedAmount + el.vatAmount),
        uploadedAt: now,
      }
      again.rejectionReason = undefined
      again.iban = o.iban
      move(again, 'INVOICE_UPLOADED', user.name, `Recibo corrigido: ${body.fileName}`)
      if (again.issue && !again.issue.resolvedAt) {
        pushMessage(again.issue, { at: now, byName: user.name, side: 'REPORTER', text: 'Enviou o recibo corrigido.', event: 'RESENT' })
        pushMessage(again.issue, { at: now, byName: user.name, side: 'REPORTER', text: '', attachmentName: body.fileName, fileId: uploadIdFor(body.fileName) })
        const t = issueInfo('PAYOUT', again.id)
        notifyIssue(t.payerUsers, t, 'Recibo reenviado', `${o.name} enviou o recibo corrigido: ${again.campaignTitle} (prestação ${again.installment}).`, now)
      } else toCheck(again)
      audit(user.name, 'payout.resend', `payout_request/${again.id}`, { status: 'REJECTED' }, { status: again.status, fileName: body.fileName })
      return again
    }
    const p: PayoutRequest = {
      id: newId(),
      beneficiaryOrgId: o.id,
      beneficiaryName: o.name,
      beneficiaryType: o.type,
      iban: o.iban,
      campaignId: c.id,
      campaignTitle: `${c.advertiserName.split(',')[0]} — ${c.title}`,
      ...period,
      installment: el.installment!,
      dueOn: el.nextAllowedAt!,
      amount: el.estimatedAmount,
      vatAmount: el.vatAmount,
      lines: el.lines,
      status: 'REQUESTED',
      paidBy: c.paymentBy,
      payerName: el.payerName,
      invoice: { docType, fileName: body.fileName, fileId: uploadIdFor(body.fileName), amount: round2(el.estimatedAmount + el.vatAmount), uploadedAt: now },
      fundsReceived: c.paymentBy === 'AGENCY' || fundsReceived(c.id, el.installment!),
      batchId: null,
      history: [{ at: now, status: 'REQUESTED', by: user.name }],
      requestedAt: now,
      paidAt: null,
    }
    move(p, 'AWAITING_INVOICE', user.name)
    move(p, 'INVOICE_UPLOADED', user.name, body.fileName)
    d.payouts.push(p)
    toCheck(p)
    audit(user.name, 'payout.request', `payout_request/${p.id}`, null, {
      amount: p.amount,
      vat: p.vatAmount,
      installment: p.installment,
      fileName: body.fileName,
    })
    return p
  }),

  // --- administração: conferência do recibo por campanha --------------------------------------------
  route.post('/payout-requests/:id/validate', ({ user, params, body, now }) => {
    requireFinance(user)
    const p = find(getDb().payouts, params.id, 'Pedido')
    const note = String(body.note ?? '').trim() || undefined
    if (body.decision === 'APPROVE') {
      move(p, 'INVOICE_VALID', user.name, note ?? 'Recibo conferido')
      closeRejection(p, user.name, now)
      autoApprove(p)
    } else if (body.decision === 'REJECT') rejectPayout(p, user.name, note, now)
    else throw badRequest('Decisão inválida.')
    audit(user.name, `payout.validate.${String(body.decision).toLowerCase()}`, `payout_request/${p.id}`, null, { status: p.status, note })
    return p
  }),

  // --- empresa de publicidade: a receber das marcas e a pagar ------------------------------------------
  route.get('/agency/payments', ({ user }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const d = getDb()
    const campaigns = d.campaigns.filter((c) => c.agencyOrgId === user.orgId)
    const mine = new Set(campaigns.map((c) => c.id))
    const legs = (leg: 'BRAND_TO_AGENCY' | 'AGENCY_TO_PLATFORM') =>
      d.receivables
        .filter((r) => r.leg === leg && mine.has(r.campaignId))
        .sort((a, b) => Number(a.status === 'PAID') - Number(b.status === 'PAID') || a.dueOn.localeCompare(b.dueOn))
    const result: AgencyPayments = {
      toReceive: legs('BRAND_TO_AGENCY'),
      toPlatform: legs('AGENCY_TO_PLATFORM'),
      direct: campaigns
        .filter((c) => c.paymentBy === 'AGENCY' && !['DRAFT', 'CANCELLED'].includes(c.status))
        .map((c) => ({ campaignId: c.id, title: titleOf(c), lines: directPayLines(c.id) })),
      // Nas campanhas pagas pela Via Media, a parte da empresa acaba quando a Via Media confirma todas as prestações.
      campaigns: campaigns
        .filter((c) => !['DRAFT', 'CANCELLED'].includes(c.status))
        .map((c): PaymentCampaign => ({
          campaignId: c.id,
          title: titleOf(c),
          paymentBy: c.paymentBy,
          payerName: payerOf(c),
          agencyName: c.agencyName,
          receiveDone: legsDone(c.id, 'BRAND_TO_AGENCY'),
          payDone: c.paymentBy === 'AGENCY' ? payoutsDone(c.id) : legsDone(c.id, 'AGENCY_TO_PLATFORM'),
        })),
    }
    return result
  }),

  /** Todos os recibos das campanhas da empresa, pagas por ela ou pela Via Media, para consultar e descarregar. */
  route.get('/agency/receipts', ({ user }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const d = getDb()
    const mine = new Set(d.campaigns.filter((c) => c.agencyOrgId === user.orgId).map((c) => c.id))
    return d.payouts.filter((p) => mine.has(p.campaignId) && p.invoice).sort((a, b) => b.invoice!.uploadedAt.localeCompare(a.invoice!.uploadedAt))
  }),

  /** Simples: a empresa vê o recibo, marca que está OK (ou recusa com motivo) e depois marca como pago. */
  route.post('/agency/payments/:id/decision', ({ user, params, body, now }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const d = getDb()
    const p = find(d.payouts, params.id, 'Pedido')
    if (p.paidBy !== 'AGENCY' || find(d.campaigns, p.campaignId).agencyOrgId !== user.orgId) throw forbidden()
    const note = String(body.note ?? '').trim() || undefined
    if (body.decision === 'OK') {
      move(p, 'INVOICE_VALID', user.name, 'Recibo conferido')
      closeRejection(p, user.name, now)
    } else if (body.decision === 'PAY') {
      payByAgency(p, user.name, now)
      closeRejection(p, user.name, now)
    } else if (body.decision === 'REJECT') rejectPayout(p, user.name, note, now)
    else throw badRequest('Decisão inválida.')
    audit(user.name, `agency_payment.${String(body.decision).toLowerCase()}`, `payout_request/${p.id}`, null, { status: p.status, note })
    return p
  }),

  /** Valor e data combinados com a marca: preenchidos pela empresa de publicidade, e a marca é avisada. */
  route.put('/agency/receivables/:id', ({ user, params, body }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const d = getDb()
    const r = find(d.receivables, params.id)
    const c = find(d.campaigns, r.campaignId)
    if (r.leg !== 'BRAND_TO_AGENCY' || c.agencyOrgId !== user.orgId) throw forbidden()
    const amount = Number(body.amount)
    const errors: Record<string, string> = {}
    if (!(amount > 0)) errors.amount = 'Indique o valor.'
    if (!body.dueOn) errors.dueOn = 'Indique a data.'
    if (Object.keys(errors).length) throw badRequest('Verifique o valor e a data.', errors)
    const before = { amount: r.amount, dueOn: r.dueOn }
    r.amount = round2(amount)
    r.dueOn = body.dueOn
    r.status = Date.parse(r.dueOn) + DAY < nowMs() ? 'OVERDUE' : 'PENDING'
    r.reminderSentAt = undefined
    r.dueNoticeSentAt = undefined
    if (c.advertiserOrgId)
      notify(
        usersOfOrg(c.advertiserOrgId),
        'Pagamento da campanha',
        `${r.campaignTitle}: ${r.amount.toFixed(2)} € até ${r.dueOn}. Aviso enviado também por e-mail.`,
        `/brand/payments/pay/${c.id}`,
      )
    audit(user.name, 'receivable.update', `receivable/${r.id}`, before, { amount: r.amount, dueOn: r.dueOn })
    return r
  }),

  route.post('/agency/receivables/:id/mark-paid', ({ user, params, now }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const d = getDb()
    const r = find(d.receivables, params.id)
    const c = find(d.campaigns, r.campaignId)
    if (r.leg !== 'BRAND_TO_AGENCY' || c.agencyOrgId !== user.orgId) throw forbidden()
    if (r.status === 'PAID') return r
    r.status = 'PAID'
    r.paidAt = now
    // A marca vê o pagamento passar de "a confirmar" a pago.
    if (c.advertiserOrgId)
      notify(
        usersOfOrg(c.advertiserOrgId),
        'Pagamento confirmado',
        `${r.campaignTitle}: ${r.toName} confirmou que recebeu ${r.amount.toFixed(2)} €.`,
        `/brand/payments/pay/${c.id}?tab=paid`,
      )
    audit(user.name, 'receivable.mark_paid', `receivable/${r.id}`, null, { status: 'PAID' })
    return r
  }),

  /** A empresa de publicidade dá baixa da prestação que pagou à Via Media: fica logo recebida. */
  route.post('/agency/platform-payments/:id/mark-paid', ({ user, params, body, now }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const d = getDb()
    const r = find(d.receivables, params.id)
    if (r.leg !== 'AGENCY_TO_PLATFORM' || find(d.campaigns, r.campaignId).agencyOrgId !== user.orgId) throw forbidden()
    if (r.status === 'PAID' || r.declaredPaidAt) return r
    receiveFromAgency(r, now, String(body.proofName ?? '').trim() || undefined)
    notify(
      platformUsers('PLATFORM_FINANCE'),
      'Pagamento recebido',
      `${r.fromName} pagou ${r.amount.toFixed(2)} € (${r.campaignTitle}). Se o valor não entrou, reporte em Recebidos.`,
      `/admin/payments/receive/${r.campaignId}?tab=received`,
    )
    audit(user.name, 'receivable.declare_paid', `receivable/${r.id}`, null, { declaredPaidAt: now })
    return r
  }),

  /** Dar baixa em lote: recibos conferidos (quem recebe é avisado) e prestações à Via Media (ficam logo recebidas). */
  route.post('/agency/payments/batch-paid', ({ user, body, now }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const list = agencyPayables(user.orgId, Array.isArray(body.ids) ? body.ids.map(String) : [])
    // Quem paga à Via Media anexa o comprovativo da transferência; fica a ser o comprovativo do recebimento.
    const proofName = String(body.proofName ?? '').trim() || undefined
    if (!proofName && list.some((x) => x.kind === 'PLATFORM'))
      throw badRequest('Anexe o comprovativo da transferência à Via Media.', { proofName: 'Anexe o comprovativo.' })
    payAgencyList(list, user.name, now, proofName)
    audit(user.name, 'agency_payment.batch_paid', `organization/${user.orgId}`, null, { ids: list.map((x) => (x.kind === 'PAYOUT' ? x.p.id : x.r.id)) })
    return { count: list.length }
  }),

  /** Ficheiro SEPA (pain.001) com as transferências selecionadas, da conta da agência. Gerar o ficheiro já conta como pago. */
  route.get('/agency/payment-file', ({ user, url, now }) => {
    requireRoles(user, 'AGENCY_ADMIN', 'AGENCY_USER')
    const list = agencyPayables(user.orgId, (url.searchParams.get('ids') ?? '').split(',').filter(Boolean))
    const agency = org(user.orgId)
    if (!agency.paymentFile) throw conflict('O ficheiro XML não está ativo para a sua empresa. Fale com a Via Media.')
    if (!agency.iban || !isValidIban(agency.iban))
      throw conflict('Indique primeiro o IBAN da empresa, em Dados da empresa: é a conta de onde saem as transferências.')
    const items = list.map((x) =>
      x.kind === 'PLATFORM'
        ? { payoutId: x.r.id, beneficiaryName: x.r.toName, iban: x.r.toIban ?? '', amount: x.r.amount, campaignTitle: x.r.campaignTitle }
        : {
            payoutId: x.p.id,
            beneficiaryName: x.p.beneficiaryName,
            iban: x.p.iban ?? '',
            amount: gross(x.p),
            campaignTitle: `${x.p.campaignTitle} (prestação ${x.p.installment})`,
          },
    )
    for (const it of items) if (!it.iban || !isValidIban(it.iban)) throw conflict(`${it.beneficiaryName}: IBAN em falta ou inválido. Tire-o da seleção.`)
    const reference = `LOTE-${now.slice(0, 16).replace(/[-:T]/g, '')}`
    const batch: PaymentBatch = {
      id: reference,
      reference,
      createdAt: now,
      createdBy: user.name,
      status: 'EXPORTED',
      items,
      total: round2(items.reduce((s, it) => s + it.amount, 0)),
      exportedAt: now,
      paidAt: null,
    }
    for (const x of list) (x.kind === 'PLATFORM' ? x.r : x.p).exportedAt = now
    payAgencyList(list, user.name, now)
    audit(user.name, 'agency_payment.export', `organization/${user.orgId}`, null, { reference, items: items.length, total: batch.total, paid: true })
    const exec = new Date(nowMs() + DAY).toISOString().slice(0, 10)
    return new Raw(
      new HttpResponse(toSepaXml(batch, { name: agency.name, iban: agency.iban }, exec), {
        headers: { 'Content-Type': 'application/xml', 'Content-Disposition': `attachment; filename="${reference}.xml"` },
      }),
    )
  }),

  // --- administração: recebimentos das empresas, intervenientes e lotes --------------------------------
  route.post('/finance/receivables/:id/mark-paid', ({ user, params, body, now }) => {
    requireFinance(user)
    const d = getDb()
    const r = find(d.receivables, params.id)
    if (r.status === 'PAID') return r
    // O comprovativo é o que a agência anexou; a Via Media só anexa um se a agência não o tiver feito.
    const proofName = String(body.proofName ?? '').trim() || r.declaredProofName
    if (!proofName) throw badRequest('Anexe o comprovativo de pagamento.')
    r.status = 'PAID'
    r.paidAt = now
    r.proofName = proofName
    // A agência que marcou que pagou vê a prestação passar de "a confirmar" a paga.
    if (r.leg === 'AGENCY_TO_PLATFORM')
      notify(
        usersOfOrg(find(d.campaigns, r.campaignId).agencyOrgId),
        'Prestação confirmada',
        `${r.campaignTitle}: a Via Media confirmou que recebeu ${r.amount.toFixed(2)} €.`,
        `/agency/payments/pay/${r.campaignId}?tab=paid`,
      )
    if (r.leg === 'AGENCY_TO_PLATFORM')
      for (const p of d.payouts.filter((x) => x.campaignId === r.campaignId && x.paidBy === 'VIA_MEDIA' && x.installment === (r.installment ?? x.installment)))
        autoApprove(p)
    audit(user.name, 'receivable.mark_paid', `receivable/${r.id}`, { status: 'PENDING' }, { status: 'PAID', proof: r.proofName })
    return r
  }),

  /** As prestações que as empresas de publicidade pagam à Via Media (pacote com pagamentos). */
  route.get('/finance/receivables', ({ user }) => {
    requireRoles(user, 'PLATFORM_FINANCE', 'PLATFORM_ADMIN')
    return getDb()
      .receivables.filter((r) => r.leg === 'AGENCY_TO_PLATFORM')
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn))
  }),

  /** As campanhas pagas pela Via Media: concluída a receber (a empresa pagou tudo) e a pagar (todos receberam tudo). */
  route.get('/finance/payment-campaigns', ({ user }) => {
    requireRoles(user, 'PLATFORM_FINANCE', 'PLATFORM_ADMIN')
    return getDb()
      .campaigns.filter((c) => c.paymentBy === 'VIA_MEDIA' && !['DRAFT', 'CANCELLED'].includes(c.status))
      .map((c): PaymentCampaign => ({
        campaignId: c.id,
        title: titleOf(c),
        paymentBy: c.paymentBy,
        payerName: payerOf(c),
        agencyName: c.agencyName,
        receiveDone: legsDone(c.id, 'AGENCY_TO_PLATFORM'),
        payDone: payoutsDone(c.id),
      }))
  }),

  route.get('/finance/organizations', ({ user }) => {
    requireRoles(user, 'PLATFORM_FINANCE', 'PLATFORM_ADMIN', 'PLATFORM_OPS')
    return getDb().orgs
  }),

  route.get('/finance/batches', ({ user }) => {
    requireFinance(user)
    return [...getDb().batches].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }),

  route.post('/finance/batches', ({ user, body, now }) => {
    requireFinance(user)
    const d = getDb()
    const ids: string[] = body.payoutIds ?? []
    if (!ids.length) throw badRequest('Selecione pelo menos um pagamento.')
    const list = ids.map((id) => find(d.payouts, id, 'Pedido'))
    for (const p of list) {
      if (p.status !== 'APPROVED') throw conflict(`${p.beneficiaryName}: o pedido não está pronto para pagar.`)
      if (p.batchId) throw conflict(`${p.beneficiaryName}: o pedido já está noutro lote.`)
      if (!p.iban || !isValidIban(p.iban)) throw conflict(`${p.beneficiaryName}: IBAN em falta ou inválido.`)
    }
    const year = new Date(nowMs()).getFullYear()
    const seq = d.batches.filter((b) => b.reference.includes(String(year))).length + 12
    // Gerar o lote (o ficheiro XML) já conta como pago: não há um passo à parte de "marcar o lote como pago".
    const b: PaymentBatch = {
      id: newId(),
      reference: `VM-LOTE-${year}-${String(seq).padStart(4, '0')}`,
      createdAt: now,
      createdBy: user.name,
      status: 'EXPORTED',
      // Segue o valor com IVA, o que a pessoa faturou.
      items: list.map((p) => ({ payoutId: p.id, beneficiaryName: p.beneficiaryName, iban: p.iban!, amount: gross(p), campaignTitle: p.campaignTitle })),
      total: round2(list.reduce((s, p) => s + gross(p), 0)),
      exportedAt: now,
      paidAt: null,
    }
    for (const p of list) p.batchId = b.id
    d.batches.push(b)
    payBatch(b, user.name, now)
    audit(user.name, 'batch.create', `payment_batch/${b.id}`, null, { reference: b.reference, total: b.total, items: b.items.length, paid: true })
    return b
  }),

  // --- problemas com pagamentos já pagos: uma conversa entre quem recebeu e quem pagou -----------------
  // Como a API (PaymentIssueController.list): página, `resolved` (true, false ou todos) e `kind`.
  route.get('/payment-issues', ({ user, url }) => {
    const q = url.searchParams
    const page = Number(q.get('page') ?? 0)
    const size = Number(q.get('size') ?? 20)
    if (!Number.isInteger(page) || page < 0) throw badRequest('A página não pode ser negativa.', { page: 'A página não pode ser negativa.' })
    if (!Number.isInteger(size) || size < 1) throw badRequest('Peça pelo menos um problema por página.', { size: 'Peça pelo menos um problema por página.' })
    if (size > 100) throw badRequest('Peça no máximo 100 problemas por página.', { size: 'Peça no máximo 100 problemas por página.' })
    const resolved = q.get('resolved')
    const kind = q.get('kind')
    const rows = visibleIssues(user)
      .filter((t) => !kind || t.kind === kind)
      .map((t) => issueRow(user, t))
      .filter((r) => resolved === null || (r.status === 'RESOLVED') === (resolved === 'true'))
      .sort((a, b) => Number(a.status === 'RESOLVED') - Number(b.status === 'RESOLVED') || b.lastAt.localeCompare(a.lastAt))
    return pageOf(rows, page, size)
  }),

  route.get('/payment-issues/:kind/:id', ({ user, params }) => {
    const t = issueInfo(params.kind, params.id)
    if (!t.item.issue || !sideOf(user, t)) throw issueNotFound()
    return issueDetail(user, t)
  }),

  route.post('/payment-issues', ({ user, body, now }) => {
    const t = issueInfo(String(body.kind), String(body.id))
    if (!inParty(user, t.receiver)) throw issueNotFound()
    // Pago, ou indicado como pago pela agência e à espera da confirmação (o dinheiro pode não ter chegado).
    const declared = t.kind === 'RECEIVABLE' && !!(t.item as { declaredPaidAt?: string | null }).declaredPaidAt
    if (t.item.status !== 'PAID' && !declared) throw conflict('Só se reporta um problema depois de o pagamento ser feito.')
    if (!body.reason) throw badRequest('Escolha o problema.', { reason: 'Escolha o problema.' })
    if (!['NOT_RECEIVED', 'WRONG_AMOUNT', 'OTHER'].includes(body.reason)) throw issueRule('reason', 'Escolha: não recebi, valor diferente ou outro.')
    const note = String(body.note ?? '').trim() || undefined
    if (note && note.length > 2000) throw badRequest('A descrição pode ter até 2000 caracteres.', { note: 'A descrição pode ter até 2000 caracteres.' })
    if (body.reason === 'OTHER' && !note) throw issueRule('note', 'Descreva o problema.')
    if (t.item.issue && !t.item.issue.resolvedAt) throw conflict('Já há um problema por resolver neste pagamento: abra a conversa em Problemas.')
    const issue: PaymentIssue = {
      kind: t.kind,
      targetId: t.item.id,
      reason: body.reason,
      note,
      at: now,
      byName: user.name,
      resolvedAt: null,
      resolvedBy: null,
      escalatedAt: null,
      escalatedBy: null,
      messages: [],
    }
    if (note) pushMessage(issue, { at: now, byName: user.name, side: 'REPORTER', text: note })
    t.item.issue = issue
    const what = { NOT_RECEIVED: 'diz que não recebeu', WRONG_AMOUNT: 'diz que o valor recebido é diferente do combinado', OTHER: 'reportou um problema' }[
      body.reason as 'OTHER'
    ]
    notifyIssue(
      t.payerUsers,
      t,
      'Problema com um pagamento',
      `${t.receiverName} ${what}: ${t.campaignTitle} (${t.amount.toFixed(2)} €). Responda na conversa.`,
      now,
    )
    audit(user.name, 'payment.issue', `${t.audit}/${t.item.id}`, null, { reason: body.reason, note })
    return issueDetail(user, t)
  }),

  route.post('/payment-issues/:kind/:id/messages', ({ user, params, body, now }) => {
    const t = issueInfo(params.kind, params.id)
    const issue = t.item.issue
    const side = sideOf(user, t)
    if (!issue || !side) throw issueNotFound()
    if (issue.resolvedAt) throw conflict('Este problema já está resolvido.')
    // Como a API: o anexo vem pelo id do ficheiro (RNF-08); uma mensagem pode ser só o ficheiro (por exemplo, o extrato).
    const fileId = String(body.fileId ?? '').trim() || null
    const text = String(body.text ?? '').trim()
    if (text.length > 2000) throw badRequest('A mensagem pode ter até 2000 caracteres.', { text: 'A mensagem pode ter até 2000 caracteres.' })
    if (!text && !fileId) throw issueRule('text', 'Escreva a mensagem ou anexe um ficheiro.')
    // Recibo recusado: quem o enviou responde com o recibo corrigido em anexo (regra do protótipo: a API não o exige).
    const rejected = issue.reason === 'RECEIPT_REJECTED' && t.kind === 'PAYOUT' && side === 'REPORTER'
    if (rejected && !fileId) throw issueRule('fileId', 'Anexe o recibo corrigido para responder à recusa.')
    const attachmentName = fileId ? (uploadNameFor(fileId) ?? 'Anexo') : undefined
    pushMessage(issue, { at: now, byName: user.name, side, text, ...(fileId ? { attachmentName, fileId } : {}) })
    // O anexo passa a ser o recibo do pedido, e volta à conferência de quem paga.
    const pr = t.item as PayoutRequest
    if (rejected && fileId && pr.status === 'REJECTED') {
      pr.invoice = {
        docType: pr.invoice?.docType ?? 'FATURA_RECIBO',
        fileName: attachmentName!,
        fileId,
        amount: pr.invoice?.amount ?? round2(pr.amount + pr.vatAmount),
        uploadedAt: now,
      }
      pr.rejectionReason = undefined
      move(pr, 'INVOICE_UPLOADED', user.name, `Recibo corrigido: ${attachmentName}`)
      pushMessage(issue, { at: now, byName: user.name, side, text: 'Enviou o recibo corrigido.', event: 'RESENT' })
      audit(user.name, 'payout.resend', `payout_request/${pr.id}`, { status: 'REJECTED' }, { status: pr.status, fileName: attachmentName })
    }
    const preview = text ? (text.length > 120 ? text.slice(0, 117) + '…' : text) : `enviou o ficheiro ${attachmentName}`
    const others = [
      ...(side === 'REPORTER' ? [] : t.receiverUsers),
      ...(side === 'PAYER' ? [] : t.payerUsers),
      ...(issue.escalatedAt && side !== 'PLATFORM' ? platformIssueUsers() : []),
    ].filter((u) => u !== user.id)
    notifyIssue(others, t, 'Nova mensagem num problema', `${user.name}: ${preview} (${t.campaignTitle})`, now)
    return issueDetail(user, t)
  }),

  route.post('/payment-issues/:kind/:id/escalate', ({ user, params, body, now }) => {
    const t = issueInfo(params.kind, params.id)
    const issue = t.item.issue
    const side = sideOf(user, t)
    if (!issue || !side) throw issueNotFound()
    if (side === 'PLATFORM') throw forbidden()
    if (t.receiver === 'PLATFORM' || t.payer === 'PLATFORM') throw conflict('Este pagamento já é com a Via Media: escreva na conversa.')
    if (issue.resolvedAt) throw conflict('Este problema já está resolvido.')
    if (issue.escalatedAt) throw conflict('A Via Media já foi chamada a ajudar.')
    const note = String(body.note ?? '').trim()
    issue.escalatedAt = now
    issue.escalatedBy = user.name
    pushMessage(issue, { at: now, byName: user.name, side, text: note ? `Pediu ajuda à Via Media: ${note}` : 'Pediu ajuda à Via Media.', event: 'ESCALATED' })
    notifyIssue(
      platformIssueUsers(),
      t,
      'Pedido de ajuda num pagamento',
      `${user.name} pediu ajuda à Via Media: ${t.campaignTitle}, ${t.receiverName} ← ${t.payerName}.`,
      now,
    )
    notifyIssue(
      (side === 'REPORTER' ? t.payerUsers : t.receiverUsers).filter((u) => u !== user.id),
      t,
      'A Via Media entrou no problema',
      `${user.name} pediu ajuda à Via Media: ${t.campaignTitle}.`,
      now,
    )
    audit(user.name, 'payment.issue_escalated', `${t.audit}/${t.item.id}`, null, { note: note || undefined })
    return issueDetail(user, t)
  }),

  route.post('/payment-issues/:kind/:id/resolve', ({ user, params, body, now }) => {
    const t = issueInfo(params.kind, params.id)
    const issue = t.item.issue
    const side = sideOf(user, t)
    // Quem reportou ou quem pagou dá o problema por resolvido; a Via Media também, quando lhe pediram ajuda.
    if (!issue || !side) throw issueNotFound()
    if (issue.resolvedAt) throw conflict('Este problema já está resolvido.')
    const note = String(body.note ?? '').trim()
    if (note.length > 1900) throw badRequest('A nota pode ter até 1900 caracteres.', { note: 'A nota pode ter até 1900 caracteres.' })
    // A Via Media decide com nota (como a API).
    if (side === 'PLATFORM' && !note) throw issueRule('note', 'Escreva a nota com a decisão da Via Media.')
    issue.resolvedAt = now
    issue.resolvedBy = user.name
    issue.resolutionNote = note || null
    pushMessage(issue, { at: now, byName: user.name, side, text: 'Marcou como resolvido.', event: 'RESOLVED' })
    // Recusa de recibo resolvida: o recibo (o corrigido, se foi reenviado) passa a aceite.
    if (issue.reason === 'RECEIPT_REJECTED' && t.kind === 'PAYOUT') {
      const pr = t.item as PayoutRequest
      if (pr.status === 'REJECTED') {
        pr.rejectionReason = undefined
        move(pr, 'INVOICE_UPLOADED', user.name, 'Recusa resolvida')
      }
      if (pr.status === 'INVOICE_UPLOADED') {
        move(pr, 'INVOICE_VALID', user.name, 'Recibo aceite ao resolver a recusa')
        autoApprove(pr)
      }
    }
    const others = [...t.receiverUsers, ...t.payerUsers, ...(issue.escalatedAt ? platformIssueUsers() : [])].filter((u) => u !== user.id)
    notifyIssue(others, t, 'Problema resolvido', `${user.name} marcou como resolvido o problema com ${t.campaignTitle} (${t.amount.toFixed(2)} €).`, now)
    audit(user.name, 'payment.issue_resolved', `${t.audit}/${t.item.id}`, null, { resolvedAt: now, note: note || undefined })
    return issueDetail(user, t)
  }),

  route.get('/finance/batches/:id/export', ({ user, params, url, now }) => {
    requireFinance(user)
    const d = getDb()
    const b = find(d.batches, params.id, 'Lote')
    const platform = d.orgs.find((o) => o.type === 'PLATFORM')!
    const format = url.searchParams.get('format') === 'csv' ? 'csv' : 'sepa'
    const exec = new Date(nowMs() + DAY).toISOString().slice(0, 10)
    const content = format === 'csv' ? toCsv(b) : toSepaXml(b, { name: platform.name, iban: platform.iban! }, exec)
    if (b.status === 'GENERATED') b.status = 'EXPORTED'
    b.exportedAt = now
    audit(user.name, `batch.export.${format}`, `payment_batch/${b.id}`, null, { reference: b.reference })
    return new Raw(
      new HttpResponse(content, {
        headers: {
          'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/xml',
          'Content-Disposition': `attachment; filename="${b.reference}.${format === 'csv' ? 'csv' : 'xml'}"`,
        },
      }),
    )
  }),

  /**
   * Pagamentos feitos à parte no banco, sem XML: um ou vários de uma vez. Não pede comprovativo; se o dinheiro não
   * chegar, quem recebe reporta o problema e anexa o que for preciso na conversa.
   */
  route.post('/finance/payouts/mark-paid', ({ user, body, now }) => {
    requireFinance(user)
    const d = getDb()
    const ids = [...new Set<string>((Array.isArray(body.ids) ? (body.ids as unknown[]) : []).map((x) => String(x)))]
    if (!ids.length) throw badRequest('Selecione pelo menos um pagamento.')
    const list = ids.map((id) => find(d.payouts, id, 'Pedido'))
    for (const p of list) {
      if (p.status === 'PAID') continue
      if (p.status !== 'APPROVED') throw conflict(`${p.beneficiaryName}: o pagamento ainda não está pronto a pagar.`)
      if (p.batchId) throw conflict(`${p.beneficiaryName}: este pagamento já seguiu num lote.`)
    }
    for (const p of list.filter((x) => x.status !== 'PAID')) {
      move(p, 'PAID', user.name, 'Pago à parte (sem XML)')
      p.paidAt = now
      notify(
        beneficiaryUsers(p),
        'Pagamento efetuado',
        `${gross(p).toFixed(2)} € transferidos (${p.campaignTitle}, prestação ${p.installment}).`,
        receiveLink(p, 'received'),
      )
      audit(user.name, 'payout.mark_paid', `payout/${p.id}`, { status: 'APPROVED' }, { status: 'PAID' })
    }
    return list
  }),

  route.post('/finance/batches/:id/mark-paid', ({ user, params, now }) => {
    requireFinance(user)
    const d = getDb()
    const b = find(d.batches, params.id, 'Lote')
    if (b.status === 'PAID') return b
    if (b.status !== 'EXPORTED') throw conflict('Gere o ficheiro e faça as transferências antes de marcar como pago.')
    payBatch(b, user.name, now)
    audit(user.name, 'batch.mark_paid', `payment_batch/${b.id}`, { status: 'EXPORTED' }, { status: 'PAID', total: b.total })
    return b
  }),
]
