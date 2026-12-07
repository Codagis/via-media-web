import type { ProblemDetail } from './types'

export const API_MODE = import.meta.env.VITE_API_MODE ?? 'mock'
const BASE = `${import.meta.env.VITE_API_URL ?? '/api'}/v1`

export class ApiError extends Error {
  constructor(readonly problem: ProblemDetail) {
    super(problem.detail ?? problem.title)
  }
  get status() {
    return this.problem.status
  }
  get fieldErrors() {
    return this.problem.errors ?? {}
  }
}

function readCookie(name: string) {
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith(name + '='))
    ?.split('=')[1]
}

export const newIdempotencyKey = () => crypto.randomUUID()

interface Options {
  idempotencyKey?: string
  signal?: AbortSignal
}

/**
 * Cliente único: web com cookie HttpOnly + CSRF (X-XSRF-TOKEN); erros em Problem Details tratados aqui.
 * No app Capacitor o token Bearer entra pelo mesmo ponto (shared/auth).
 */
async function request<T>(method: string, path: string, body?: unknown, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (method !== 'GET') {
    const xsrf = readCookie('XSRF-TOKEN')
    if (xsrf) headers['X-XSRF-TOKEN'] = decodeURIComponent(xsrf)
  }
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey
  const bearer = authToken?.()
  if (bearer) headers.Authorization = `Bearer ${bearer}`

  let res: Response
  try {
    res = await fetch(BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      signal: opts.signal,
    })
  } catch {
    throw new ApiError({ type: 'about:blank', title: 'Sem ligação', status: 0, detail: 'Não foi possível contactar o servidor. Verifique a ligação.' })
  }
  if (res.status === 204) return undefined as T
  const isProblem = (res.headers.get('Content-Type') ?? '').includes('problem+json')
  if (!res.ok || isProblem) {
    let problem: ProblemDetail
    try {
      problem = await res.json()
    } catch {
      problem = { type: 'about:blank', title: res.statusText || 'Erro', status: res.status }
    }
    if (res.status === 401) onUnauthorized?.()
    throw new ApiError({ ...problem, status: problem.status ?? res.status })
  }
  return (await res.json()) as T
}

let onUnauthorized: (() => void) | null = null
let authToken: (() => string | null) | null = null
export function configureClient(o: { onUnauthorized?: () => void; authToken?: () => string | null }) {
  onUnauthorized = o.onUnauthorized ?? null
  authToken = o.authToken ?? null
}

export const api = {
  get: <T>(path: string, opts?: Options) => request<T>('GET', path, undefined, opts),
  post: <T>(path: string, body?: unknown, opts?: Options) => request<T>('POST', path, body ?? {}, opts),
  put: <T>(path: string, body?: unknown, opts?: Options) => request<T>('PUT', path, body ?? {}, opts),
  del: <T>(path: string, opts?: Options) => request<T>('DELETE', path, undefined, opts),
}

/** Descarrega um ficheiro gerado pela API (ex.: lote SEPA) sem abrir nova janela. */
export async function download(path: string) {
  const res = await fetch(BASE + path, { credentials: 'same-origin' })
  if (!res.ok) throw new ApiError(await res.json().catch(() => ({ type: 'about:blank', title: 'Erro', status: res.status })))
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'ficheiro'
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return name
}

/** Upload direto ao storage por URL pré-assinada: o ficheiro não passa pela API. */
export async function uploadToStorage(uploadUrl: string, file: Blob) {
  const res = await fetch(uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } })
  if (!res.ok) throw new ApiError({ type: 'about:blank', title: 'Falha no envio', status: res.status, detail: 'O envio do ficheiro falhou. Tente de novo.' })
}
