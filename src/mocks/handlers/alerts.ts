import type { AccountAlert, BlockedAccountInfo, User } from '@/shared/api/types'
import { audit, getDb, newId, notify, nowIso, persist, platformUsers, type Db } from '../db'
import { badRequest, conflict, find, forbidden, isPlatform, requireRoles, route } from './http'

/**
 * Alertas de suspensão e bloqueios (reunião de 20/11): não há suspensão temporária, só o alerta (a pessoa continua a
 * trabalhar, com um aviso grande e um prazo para corrigir) e o bloqueio definitivo (entra só para ver o histórico, os
 * pagamentos pendentes e recorrer). Cada aviso fica registado, com a data em que a pessoa o abriu, como prova.
 */

const ADMIN_OPS = ['PLATFORM_ADMIN', 'PLATFORM_OPS'] as const

export const alertsOf = (d: Db): AccountAlert[] => (d.accountAlerts ??= [])

/** O alerta em vigor da pessoa (o mais recente), se houver. */
export const activeWarning = (userId: string) =>
  alertsOf(getDb())
    .filter((a) => a.userId === userId && a.kind === 'WARNING' && a.active)
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0] ?? null

function close(a: AccountAlert, note: string) {
  a.active = false
  a.closedNote = note
  a.closedAt = nowIso()
}

/** Cria o alerta ou o bloqueio: avisa a pessoa e, no bloqueio, a conta passa a só leitura. */
export function sendAlert(by: User, input: { userId: string; kind: 'WARNING' | 'BLOCK'; reason: string; message: string; deadline?: string | null }) {
  const d = getDb()
  const target = find(d.users, input.userId, 'Utilizador')
  if (isPlatform(target)) throw badRequest('A equipa da Via Media gere-se em Equipa.')
  if (target.id === by.id) throw badRequest('Não pode enviar um alerta a si próprio.')
  const reason = String(input.reason ?? '').trim()
  const message = String(input.message ?? '').trim()
  const fields: Record<string, string> = {}
  if (reason.length < 3) fields.reason = 'Indique o motivo.'
  if (message.length < 10) fields.message = 'Escreva a mensagem.'
  if (input.kind === 'WARNING' && !input.deadline) fields.deadline = 'Indique até quando a pessoa tem para corrigir.'
  if (Object.keys(fields).length) throw badRequest('Verifique os campos.', fields)
  if (input.kind === 'BLOCK' && target.status === 'BLOCKED') throw conflict('Esta conta já está bloqueada.')
  const o = d.orgs.find((x) => x.id === target.orgId)
  const a: AccountAlert = {
    id: newId(),
    userId: target.id,
    userName: target.name,
    userEmail: target.email,
    orgName: o?.name ?? '',
    orgType: o?.type ?? 'INDEPENDENT',
    kind: input.kind,
    reason,
    message,
    deadline: input.kind === 'WARNING' ? (input.deadline ?? null) : null,
    sentAt: nowIso(),
    sentBy: by.name,
    seenAt: null,
    active: true,
    appeal: null,
  }
  // Um alerta novo substitui o anterior; o bloqueio encerra os alertas em vigor.
  for (const x of alertsOf(d))
    if (x.userId === target.id && x.active && (input.kind === 'BLOCK' || x.kind === 'WARNING'))
      close(x, input.kind === 'BLOCK' ? 'Substituído pelo bloqueio' : 'Substituído por um alerta novo')
  alertsOf(d).push(a)
  if (input.kind === 'BLOCK') {
    const before = target.status
    target.status = 'BLOCKED'
    target.statusReason = reason
    audit(by.name, 'user.status', `user/${target.id}`, { status: before }, { status: 'BLOCKED', reason })
  }
  notify([target.id], input.kind === 'BLOCK' ? 'Conta bloqueada' : 'Alerta: risco de suspensão', reason, null)
  audit(by.name, input.kind === 'BLOCK' ? 'account.block' : 'account.warning', `user/${target.id}`, null, { reason, deadline: a.deadline })
  persist()
  return a
}

export const alertHandlers = [
  route.get('/admin/alert-templates', ({ user }) => {
    requireRoles(user, ...ADMIN_OPS)
    return getDb().alertTemplates ?? null
  }),

  /** A administração muda os textos de base; {nome}, {conta}, {motivo} e {prazo} são preenchidos ao enviar. */
  route.put('/admin/alert-templates', ({ user, body }) => {
    requireRoles(user, ...ADMIN_OPS)
    const d = getDb()
    const fields: Record<string, string> = {}
    const t = { WARNING: String(body?.WARNING ?? '').trim(), BLOCK: String(body?.BLOCK ?? '').trim() }
    for (const k of ['WARNING', 'BLOCK'] as const) if (t[k].length < 20) fields[k] = 'Escreva a mensagem (pelo menos 20 caracteres).'
    if (!t.WARNING.includes('{prazo}')) fields.WARNING ??= 'O alerta tem de ter {prazo}, a data até à qual a pessoa pode corrigir.'
    if (Object.keys(fields).length) throw badRequest('Verifique os campos.', fields)
    const before = d.alertTemplates ?? null
    d.alertTemplates = t
    audit(user.name, 'account.alert_templates', 'alert_templates', before, t)
    persist()
    return t
  }),

  route.get('/admin/account-alerts', ({ user }) => {
    requireRoles(user, ...ADMIN_OPS)
    // Recursos por decidir primeiro, depois os avisos em vigor; os encerrados descem.
    return [...alertsOf(getDb())].sort(
      (a, b) =>
        Number(!!b.appeal && b.appeal.status === 'PENDING') - Number(!!a.appeal && a.appeal.status === 'PENDING') ||
        Number(b.active) - Number(a.active) ||
        b.sentAt.localeCompare(a.sentAt),
    )
  }),

  route.post('/admin/account-alerts', ({ user, body }) => {
    requireRoles(user, ...ADMIN_OPS)
    if (body?.kind !== 'WARNING' && body?.kind !== 'BLOCK') throw badRequest('Escolha alerta ou bloqueio.')
    return sendAlert(user, body)
  }),

  /** Retirar um alerta (a pessoa corrigiu) ou desbloquear a conta. */
  route.post('/admin/account-alerts/:id/close', ({ user, params, body }) => {
    requireRoles(user, ...ADMIN_OPS)
    const d = getDb()
    const a = find(alertsOf(d), params.id, 'Alerta')
    if (!a.active) throw conflict('Este aviso já não está em vigor.')
    const note = String(body?.note ?? '').trim() || (a.kind === 'BLOCK' ? 'Conta desbloqueada' : 'Alerta retirado')
    close(a, note)
    if (a.appeal?.status === 'PENDING') Object.assign(a.appeal, { status: 'ACCEPTED', answer: note, decidedAt: nowIso(), decidedBy: user.name })
    if (a.kind === 'BLOCK') {
      const target = find(d.users, a.userId, 'Utilizador')
      target.status = 'ACTIVE'
      target.statusReason = undefined
      audit(user.name, 'user.status', `user/${target.id}`, { status: 'BLOCKED' }, { status: 'ACTIVE', reason: note })
    }
    notify([a.userId], a.kind === 'BLOCK' ? 'Conta desbloqueada' : 'Alerta retirado', note, null)
    audit(user.name, a.kind === 'BLOCK' ? 'account.unblock' : 'account.warning_closed', `user/${a.userId}`, { active: true }, { active: false, note })
    persist()
    return a
  }),

  /** Decidir o recurso: aceite, o alerta sai (ou a conta é desbloqueada); recusado, fica como está, com a resposta. */
  route.post('/admin/account-alerts/:id/appeal', ({ user, params, body }) => {
    requireRoles(user, ...ADMIN_OPS)
    const d = getDb()
    const a = find(alertsOf(d), params.id, 'Alerta')
    if (a.appeal?.status !== 'PENDING') throw conflict('Este recurso já foi decidido.')
    const answer = String(body?.answer ?? '').trim()
    if (answer.length < 3) throw badRequest('Verifique os campos.', { answer: 'Escreva a resposta para a pessoa.' })
    const accept = !!body?.accept
    Object.assign(a.appeal, { status: accept ? 'ACCEPTED' : 'REJECTED', answer, decidedAt: nowIso(), decidedBy: user.name })
    if (accept && a.active) {
      close(a, 'Recurso aceite')
      if (a.kind === 'BLOCK') {
        const target = find(d.users, a.userId, 'Utilizador')
        target.status = 'ACTIVE'
        target.statusReason = undefined
      }
    }
    notify([a.userId], accept ? 'Recurso aceite' : 'Recurso recusado', answer, null)
    audit(user.name, 'account.appeal_decision', `user/${a.userId}`, { appeal: 'PENDING' }, { appeal: a.appeal.status, answer })
    persist()
    return a
  }),

  // --- do lado da pessoa ------------------------------------------------------------------------------
  route.get(
    '/me/account-alerts',
    ({ user }) =>
      alertsOf(getDb())
        .filter((a) => a.userId === user.id)
        .sort((a, b) => b.sentAt.localeCompare(a.sentAt)),
    { allowBlocked: true },
  ),

  /** Abriu o aviso: a data fica registada como prova. */
  route.post(
    '/me/account-alerts/:id/seen',
    ({ user, params }) => {
      const a = find(alertsOf(getDb()), params.id, 'Alerta')
      if (a.userId !== user.id) throw forbidden()
      if (!a.seenAt) {
        a.seenAt = nowIso()
        audit(user.name, 'account.alert_seen', `user/${user.id}`, null, { alert: a.id })
        persist()
      }
      return a
    },
    { allowBlocked: true },
  ),

  route.post(
    '/me/account-alerts/:id/appeal',
    ({ user, params, body }) => {
      const a = find(alertsOf(getDb()), params.id, 'Alerta')
      if (a.userId !== user.id) throw forbidden()
      if (!a.active) throw conflict('Este aviso já não está em vigor.')
      if (a.appeal)
        throw conflict(a.appeal.status === 'PENDING' ? 'O seu recurso já foi enviado e está a ser analisado.' : 'Este aviso já teve um recurso decidido.')
      const text = String(body?.text ?? '').trim()
      if (text.length < 20) throw badRequest('Verifique os campos.', { text: 'Explique em pelo menos 20 caracteres porque discorda.' })
      a.appeal = { text, at: nowIso(), status: 'PENDING' }
      a.seenAt ??= nowIso()
      notify(
        [...platformUsers('PLATFORM_ADMIN'), ...platformUsers('PLATFORM_OPS')],
        'Recurso de uma decisão',
        `${user.name} recorreu ${a.kind === 'BLOCK' ? 'do bloqueio' : 'do alerta'}: ${a.reason}`,
        '/admin/problems?tab=a',
      )
      audit(user.name, 'account.appeal', `user/${user.id}`, null, { alert: a.id })
      persist()
      return a
    },
    { allowBlocked: true },
  ),

  /** A tela da conta bloqueada: o motivo, os avisos, o que tem por receber e as últimas notificações. */
  route.get(
    '/me/blocked-account',
    ({ user }): BlockedAccountInfo => {
      const d = getDb()
      const open = d.payouts.filter((p) => p.beneficiaryOrgId === user.orgId && p.status !== 'PAID' && p.status !== 'REJECTED')
      return {
        reason: user.statusReason ?? '',
        alerts: alertsOf(d)
          .filter((a) => a.userId === user.id)
          .sort((a, b) => b.sentAt.localeCompare(a.sentAt)),
        pendingPayments: { count: open.length, amount: Math.round(open.reduce((s, p) => s + p.amount, 0) * 100) / 100 },
        history: d.notifications
          .filter((n) => n.userId === user.id)
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, 15)
          .map((n) => ({ at: n.at, text: `${n.title}: ${n.body}` })),
      }
    },
    { allowBlocked: true },
  ),
]
