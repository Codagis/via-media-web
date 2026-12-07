import { Capacitor } from '@capacitor/core'

/**
 * Login pelo Keycloak (OpenID Connect, authorization code com PKCE S256), sem segredo no browser.
 *
 * - Os tokens ficam só em memória (nunca em localStorage/sessionStorage). Ao recarregar a página, o login
 *   repete-se sem pedir a palavra-passe enquanto a sessão do Keycloak estiver ativa.
 * - A renovação é automática e só quando um pedido precisa: se a pessoa esteve 30 minutos sem usar o
 *   site, não se renova e a sessão termina (as 10 horas no total são controladas pelo Keycloak).
 * - No app (Capacitor) usa o cliente via-media-app; na web, o via-media-web.
 */

const KEYCLOAK_URL = (import.meta.env.VITE_KEYCLOAK_URL ?? 'http://localhost:8180').replace(/\/+$/, '')
const REALM = import.meta.env.VITE_KEYCLOAK_REALM ?? 'via-media'
const CLIENT_ID = Capacitor.isNativePlatform() ? 'via-media-app' : (import.meta.env.VITE_KEYCLOAK_CLIENT_ID ?? 'via-media-web')
const OIDC_URL = `${KEYCLOAK_URL}/realms/${REALM}/protocol/openid-connect`

/** Igual ao ssoSessionIdleTimeout do realm (30 minutos). */
export const IDLE_LIMIT_MS = 30 * 60_000
export const CALLBACK_PATH = '/auth/callback'
/** Dados de um login em curso (state, verificador PKCE e página de regresso). Não são tokens. */
const PENDING_KEY = 'via-media.login'
/** Renova o token de acesso quando faltam menos de 30 s para expirar. */
const EXPIRY_MARGIN_MS = 30_000

/** Motivo de fim de sessão, mostrado na página de login. */
export type EndReason = 'expirada' | 'sem-conta' | 'suspensa' | 'segundo-fator'

interface Tokens {
  access: string
  accessExpiresAt: number
  refresh: string
  idToken: string
}

interface PendingLogin {
  state: string
  verifier: string
  returnTo: string
}

export interface LoginOptions {
  /** Página a abrir depois do login. Por omissão, a atual. */
  returnTo?: string
  /** "login" obriga a repetir a palavra-passe e o código (segundo fator). */
  prompt?: 'login'
  /** 0 = login novo agora mesmo (confirmação recente para operações sensíveis). */
  maxAge?: number
}

let tokens: Tokens | null = null
let lastActivity = Date.now()
let refreshing: Promise<boolean> | null = null
let completing: Promise<string> | null = null

export const isAuthenticated = () => tokens !== null
const redirectUri = () => `${window.location.origin}${CALLBACK_PATH}`
const currentPath = () => window.location.pathname + window.location.search

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
const randomString = (size: number) => base64Url(crypto.getRandomValues(new Uint8Array(size)))
const codeChallenge = async (verifier: string) => base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))

/** Conta como uso do site: cliques, teclado e toques. Pedidos automáticos (ex.: notificações) não contam. */
export function startActivityTracking() {
  const mark = () => {
    lastActivity = Date.now()
  }
  for (const event of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(event, mark, { passive: true, capture: true })
}

/** Vai para o login do Keycloak. Com a sessão do Keycloak ativa, volta logo sem pedir nada. */
export async function login({ returnTo = currentPath(), prompt, maxAge }: LoginOptions = {}) {
  const pending: PendingLogin = { state: randomString(16), verifier: randomString(48), returnTo }
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending))
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: 'openid',
    state: pending.state,
    code_challenge: await codeChallenge(pending.verifier),
    code_challenge_method: 'S256',
    ui_locales: 'pt',
  })
  if (prompt) params.set('prompt', prompt)
  if (maxAge !== undefined) params.set('max_age', String(maxAge))
  window.location.assign(`${OIDC_URL}/auth?${params}`)
}

/** Página "Esqueci a palavra-passe" do Keycloak. */
export function resetPasswordUrl() {
  return `${KEYCLOAK_URL}/realms/${REALM}/login-actions/reset-credentials?${new URLSearchParams({ client_id: CLIENT_ID })}`
}

/**
 * Conclui o login na página de regresso: valida o state e troca o código pelos tokens.
 * Devolve a página a abrir. Uma só vez por regresso (o React pode chamar duas vezes em desenvolvimento).
 */
export function completeLogin(search: string): Promise<string> {
  completing ??= exchangeCode(search)
  return completing
}

async function exchangeCode(search: string) {
  const params = new URLSearchParams(search)
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as PendingLogin | null
  sessionStorage.removeItem(PENDING_KEY)
  if (params.get('error')) throw new Error(params.get('error_description') ?? 'O login foi cancelado.')
  const code = params.get('code')
  if (!pending || !code || params.get('state') !== pending.state) throw new Error('O pedido de login não é válido ou já foi usado. Entre novamente.')
  await requestTokens({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: pending.verifier })
  lastActivity = Date.now()
  return pending.returnTo
}

async function requestTokens(body: Record<string, string>) {
  const res = await fetch(`${OIDC_URL}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...body }),
  })
  if (!res.ok) throw new Error('O Keycloak recusou o pedido de token.')
  const data = (await res.json()) as { access_token: string; expires_in: number; refresh_token: string; id_token?: string }
  tokens = {
    access: data.access_token,
    accessExpiresAt: Date.now() + data.expires_in * 1000,
    refresh: data.refresh_token,
    idToken: data.id_token ?? tokens?.idToken ?? '',
  }
}

/** Token de acesso para o próximo pedido, renovado se estiver a expirar. null = sem sessão. */
export async function accessToken(): Promise<string | null> {
  if (!tokens) return null
  if (tokens.accessExpiresAt - Date.now() > EXPIRY_MARGIN_MS) return tokens.access
  if (!(await refresh())) return null
  return tokens?.access ?? null
}

/**
 * Renova os tokens com o refresh token (uso único: o Keycloak devolve outro a cada renovação).
 * Recusa se a pessoa esteve 30 minutos sem usar o site; um só pedido de cada vez.
 */
export function refresh(): Promise<boolean> {
  if (!tokens) return Promise.resolve(false)
  if (Date.now() - lastActivity > IDLE_LIMIT_MS) {
    tokens = null
    return Promise.resolve(false)
  }
  refreshing ??= requestTokens({ grant_type: 'refresh_token', refresh_token: tokens.refresh })
    .then(() => true)
    .catch(() => {
      tokens = null
      return false
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

/** Termina a sessão na Via Media e no Keycloak e volta à página de login (com o motivo, se houver). */
export function logout(reason?: EndReason) {
  const idToken = tokens?.idToken
  tokens = null
  const back = `${window.location.origin}/login${reason ? `?motivo=${reason}` : ''}`
  const params = new URLSearchParams({ client_id: CLIENT_ID, post_logout_redirect_uri: back })
  if (idToken) params.set('id_token_hint', idToken)
  window.location.assign(`${OIDC_URL}/logout?${params}`)
}
