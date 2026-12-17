import { delay, http, HttpResponse, type HttpResponseResolver } from 'msw'
import type { Page, ProblemDetail, Role, User } from '@/shared/api/types'
import { getDb, getSession, nowIso, nowMs, persist, persistNow, syncFromOtherTabs } from '../db'
import { DomainError } from '../domain/reservation'
import { IllegalTransitionError } from '../domain/stateMachine'
import { runScheduler } from '../scheduler'
import { AREA, areaOfWrite } from '@/shared/lib/teamAccess'
import { effectivePerms, isTeam } from '../domain/team'

export const API = `${import.meta.env.VITE_API_URL ?? '/api'}/v1`

export class Problem extends Error {
  constructor(
    readonly status: number,
    readonly title: string,
    readonly detail?: string,
    readonly code?: string,
    readonly errors?: Record<string, string>,
  ) {
    super(detail ?? title)
  }
}

export const forbidden = (detail = 'Não tem permissão para este recurso.') => new Problem(403, 'Acesso negado', detail, 'FORBIDDEN')
export const notFound = (what = 'Recurso') => new Problem(404, `${what} não encontrado`, undefined, 'NOT_FOUND')
export const badRequest = (detail: string, errors?: Record<string, string>) => new Problem(400, 'Pedido inválido', detail, 'VALIDATION', errors)
export const conflict = (detail: string, code = 'CONFLICT') => new Problem(409, 'Conflito', detail, code)

function problemResponse(p: ProblemDetail) {
  return HttpResponse.json(p, { status: p.status, headers: { 'Content-Type': 'application/problem+json' } })
}

export function sessionUserId(): string | null {
  return getSession()
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- corpo dos pedidos do mock sem tipo fixo
export interface Ctx<B = any> {
  request: Request
  params: Record<string, string>
  url: URL
  body: B
  user: User
  now: string
  nowMs: number
}

type Fn = (ctx: Ctx) => unknown | Promise<unknown>

function currentUser(allowBlocked = false): User {
  const d = getDb()
  const id = sessionUserId()
  const user = id ? d.users.find((u) => u.id === id) : null
  if (!user || d.revokedSessions.includes(user.id)) throw new Problem(401, 'Sessão inválida', 'Inicie sessão novamente.', 'UNAUTHENTICATED')
  // Com a conta bloqueada, a pessoa só chega ao que a tela de conta bloqueada usa (histórico, pendentes, recurso).
  if (user.status === 'BLOCKED' && allowBlocked) return user
  if (user.status !== 'ACTIVE')
    throw new Problem(403, user.status === 'BLOCKED' ? 'Conta bloqueada' : 'Conta suspensa', user.statusReason, 'ACCOUNT_' + user.status)
  return user
}

export function requireRoles(user: User, ...roles: Role[]) {
  if (!user.roles.some((r) => roles.includes(r))) throw forbidden()
}

/** Conta nova só opera depois de validada pela administração. */
export function requireApproved(user: User) {
  const o = getDb().orgs.find((x) => x.id === user.orgId)
  if (o && o.approval !== 'APPROVED') throw conflict('A sua conta ainda aguarda a validação da Via Media.', 'ACCOUNT_NOT_APPROVED')
}

export const hasRole = (user: User, ...roles: Role[]) => user.roles.some((r) => roles.includes(r))
export const isPlatform = (user: User) => hasRole(user, 'PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE')

/**
 * Envolve cada endpoint como a cadeia de filtros da API: sessão, relógio/agendador,
 * idempotência (Idempotency-Key), erros em Problem Details (RFC 7807) e latência de rede realista.
 */
type Opts = { auth?: boolean; /** A conta bloqueada também pode usar (só leitura e recurso). */ allowBlocked?: boolean }

function wrap(fn: Fn, opts: Opts = {}): HttpResponseResolver {
  return async ({ request, params }) => {
    await delay(120 + Math.random() * 180)
    try {
      // Outro separador pode ter gravado entretanto (outro perfil a pagar, a confirmar…).
      syncFromOtherTabs()
      runScheduler()
      const user = opts.auth === false ? (null as unknown as User) : currentUser(opts.allowBlocked)
      const url = new URL(request.url)
      let body: unknown = null
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        const text = await request.text()
        body = text ? JSON.parse(text) : null
      }
      // Equipa da Via Media: quem só consulta uma área não a pode alterar (a API valida, não só o menu).
      if (user && request.method !== 'GET' && isTeam(user)) {
        const area = areaOfWrite(url.pathname, body as { kind?: string } | null)
        if (area && effectivePerms(user)[area] !== 'manage')
          throw new Problem(
            403,
            'Só consulta',
            `O seu cargo só deixa consultar ${AREA[area].label}. Peça à administração para ajustar as permissões.`,
            'READ_ONLY',
          )
      }
      const idemKey = request.headers.get('Idempotency-Key')
      const d = getDb()
      const idemId = idemKey ? `${user?.id}:${request.method}:${url.pathname}:${idemKey}` : null
      if (idemId && d.idempotency[idemId] && Date.parse(d.idempotency[idemId].expiresAt) > nowMs()) {
        const saved = d.idempotency[idemId]
        return HttpResponse.json(saved.body as never, { status: saved.status, headers: { 'Idempotent-Replayed': 'true' } })
      }
      const result = await fn({ request, params: params as Record<string, string>, url, body, user, now: nowIso(), nowMs: nowMs() })
      const status = result instanceof Accepted ? 202 : request.method === 'POST' && result !== undefined ? 200 : 200
      const payload = result instanceof Accepted ? result.body : (result ?? null)
      if (idemId) d.idempotency[idemId] = { status, body: payload, expiresAt: new Date(nowMs() + 86_400_000).toISOString() }
      // As alterações gravam já, para aparecerem logo nos outros separadores.
      if (request.method === 'GET' || request.method === 'HEAD') persist()
      else persistNow()
      if (result instanceof Raw) return result.response
      return HttpResponse.json(payload as never, { status })
    } catch (e) {
      persist()
      if (e instanceof Problem)
        return problemResponse({
          type: `https://api.viamedia.pt/problems/${(e.code ?? 'error').toLowerCase()}`,
          title: e.title,
          status: e.status,
          detail: e.detail,
          code: e.code,
          fields: e.errors,
        })
      if (e instanceof DomainError)
        return problemResponse({
          type: `https://api.viamedia.pt/problems/${e.code.toLowerCase()}`,
          title: 'Regra de negócio',
          status: e.status,
          detail: e.message,
          code: e.code,
        })
      if (e instanceof IllegalTransitionError)
        return problemResponse({
          type: 'https://api.viamedia.pt/problems/illegal-transition',
          title: 'Estado alterado',
          status: 409,
          detail: 'O estado mudou entretanto. Atualize a página e tente de novo.',
          code: 'ILLEGAL_TRANSITION',
        })
      console.error('[mock-api]', e)
      return problemResponse({ type: 'about:blank', title: 'Erro interno', status: 500, detail: 'Erro inesperado no servidor.' })
    }
  }
}

export class Accepted {
  constructor(readonly body: unknown) {}
}
export class Raw {
  constructor(readonly response: Response) {}
}

export const route = {
  get: (path: string, fn: Fn, opts?: Opts) => http.get(API + path, wrap(fn, opts)),
  post: (path: string, fn: Fn, opts?: Opts) => http.post(API + path, wrap(fn, opts)),
  put: (path: string, fn: Fn, opts?: Opts) => http.put(API + path, wrap(fn, opts)),
  delete: (path: string, fn: Fn, opts?: Opts) => http.delete(API + path, wrap(fn, opts)),
}

export function find<T extends { id: string }>(list: T[], id: string, what?: string): T {
  const x = list.find((i) => i.id === id)
  if (!x) throw notFound(what)
  return x
}

/** Uma página de uma lista já filtrada e ordenada, no formato da API (PageResponse). */
export function pageOf<T>(rows: T[], page: number, size: number): Page<T> {
  return { content: rows.slice(page * size, (page + 1) * size), page, size, totalElements: rows.length, totalPages: Math.ceil(rows.length / size) }
}

export const round2 = (n: number) => Math.round(n * 100) / 100
