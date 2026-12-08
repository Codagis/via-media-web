import type { Page, ProblemDetail } from './types'

export const API_MODE = import.meta.env.VITE_API_MODE ?? 'mock'
const BASE = `${import.meta.env.VITE_API_URL ?? '/api'}/v1`

export class ApiError extends Error {
  constructor(readonly problem: ProblemDetail) {
    super(problem.detail ?? problem.title)
  }
  get status() {
    return this.problem.status
  }
  /** Erros 400 de validação: mensagem de cada campo, para mostrar junto dele (`<Field error={…}>`). */
  get fieldErrors() {
    return this.problem.fields ?? {}
  }
}

interface Options {
  /** Operação marcada (dinheiro, reservas): o cliente gera a `Idempotency-Key`, a mesma em caso de repetição. */
  idempotent?: boolean
  /** Chave escolhida por quem chama, quando a operação tem uma identidade natural (ex.: `rcv-<id>`). */
  idempotencyKey?: string
  signal?: AbortSignal
}

/** Paginação padrão da API: `page` a partir de 0 e `size` de 1 a 100 (20 por omissão). */
export const DEFAULT_PAGE_SIZE = 20
export const MAX_PAGE_SIZE = 100

export type PageQuery = { page?: number; size?: number } & Record<string, string | number | boolean | null | undefined>

/** Junta `page`, `size` e os filtros (os vazios ficam de fora) ao caminho de uma lista paginada. */
export function pagedPath(path: string, query: PageQuery = {}) {
  const { page = 0, size = DEFAULT_PAGE_SIZE, ...filters } = query
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
  params.set('page', String(Math.max(0, Math.floor(page))))
  params.set('size', String(Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(size)))))
  return `${path}${path.includes('?') ? '&' : '?'}${params}`
}

/**
 * Cliente único da API. No modo http envia o token do Keycloak (Bearer); se a API responder
 * 401 invalid_token, renova o token e repete o pedido uma vez. Erros em Problem Details tratados aqui.
 */
async function request<T>(method: string, path: string, body?: unknown, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  // Gerada uma vez por operação: se o pedido for repetido (ex.: depois de renovar o token), a API reconhece-o.
  const idempotencyKey = opts.idempotencyKey ?? (opts.idempotent ? crypto.randomUUID() : undefined)
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey

  const send = async () => {
    const bearer = await hooks.authToken?.()
    if (bearer) headers.Authorization = `Bearer ${bearer}`
    try {
      return await fetch(BASE + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'same-origin',
        signal: opts.signal,
      })
    } catch {
      throw new ApiError({
        type: 'about:blank',
        title: 'Sem ligação',
        status: 0,
        code: 'network_error',
        detail: 'Não foi possível contactar o servidor. Verifique a ligação.',
      })
    }
  }

  let res = await send()
  if (res.status === 401 && hooks.refreshToken && (await problemCode(res)) === 'invalid_token' && (await hooks.refreshToken())) res = await send()
  if (res.status === 204) return undefined as T
  const isProblem = (res.headers.get('Content-Type') ?? '').includes('problem+json')
  if (!res.ok || isProblem) {
    let problem: ProblemDetail
    try {
      problem = await res.json()
    } catch {
      problem = { type: 'about:blank', title: res.statusText || 'Erro', status: res.status }
    }
    const error = new ApiError({ ...problem, status: problem.status ?? res.status })
    if (res.status === 401) hooks.onUnauthorized?.()
    if (res.status === 401 || res.status === 403) hooks.onAuthProblem?.(error)
    throw error
  }
  return (await res.json()) as T
}

/** O "code" do Problem Details sem consumir a resposta. */
const problemCode = (res: Response) =>
  res
    .clone()
    .json()
    .then((p: ProblemDetail) => p.code)
    .catch(() => undefined)

interface ClientHooks {
  /** Mock: a sessão simulada terminou. */
  onUnauthorized?: () => void
  /** Token Bearer do pedido (modo http). */
  authToken?: () => Promise<string | null>
  /** Renova o token depois de um 401 invalid_token; true = pode repetir o pedido. */
  refreshToken?: () => Promise<boolean>
  /** 401/403 com código de sessão ou conta (ex.: account_suspended, mfa_required): decide o que fazer. */
  onAuthProblem?: (error: ApiError) => void
}

const hooks: ClientHooks = {}
/** Liga o cliente à sessão. Cada chamada acrescenta ou substitui só os ganchos indicados. */
export function configureClient(o: ClientHooks) {
  Object.assign(hooks, o)
}

export const api = {
  get: <T>(path: string, opts?: Options) => request<T>('GET', path, undefined, opts),
  post: <T>(path: string, body?: unknown, opts?: Options) => request<T>('POST', path, body ?? {}, opts),
  put: <T>(path: string, body?: unknown, opts?: Options) => request<T>('PUT', path, body ?? {}, opts),
  del: <T>(path: string, opts?: Options) => request<T>('DELETE', path, undefined, opts),
  /** Lista paginada no formato da API (`content`, `page`, `size`, `totalElements`, `totalPages`). */
  page: <T>(path: string, query?: PageQuery, opts?: Options) => request<Page<T>>('GET', pagedPath(path, query), undefined, opts),
}

/** Descarrega um ficheiro gerado pela API (ex.: lote SEPA) sem abrir nova janela. */
export async function download(path: string) {
  const bearer = await hooks.authToken?.()
  const res = await fetch(BASE + path, { credentials: 'same-origin', headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} })
  if (!res.ok) throw new ApiError(await res.json().catch(() => ({ type: 'about:blank', title: 'Erro', status: res.status })))
  const name = fileNameOf(res.headers.get('Content-Disposition') ?? '')
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return name
}

/** O nome do ficheiro no Content-Disposition: prefere `filename*` (UTF-8, com acentos) a `filename`. */
export function fileNameOf(disposition: string) {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1]
  if (encoded) {
    try {
      return decodeURIComponent(encoded)
    } catch {
      // segue para o filename simples
    }
  }
  return /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'ficheiro'
}

/**
 * Upload direto ao storage por URL pré-assinada: o ficheiro não passa pela API. `headers` são os cabeçalhos
 * assinados que a API devolve com o link (ex.: Content-Type); têm de ir iguais, senão o storage recusa.
 */
export async function uploadToStorage(uploadUrl: string, file: Blob, headers?: Record<string, string>) {
  const res = await fetch(uploadUrl, { method: 'PUT', body: file, headers: headers ?? { 'Content-Type': file.type || 'application/octet-stream' } })
  if (!res.ok) throw new ApiError({ type: 'about:blank', title: 'Falha no envio', status: res.status, detail: 'O envio do ficheiro falhou. Tente de novo.' })
}
