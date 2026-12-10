import { useEffect, type ReactNode } from 'react'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { Navigate, useLocation } from 'react-router'
import { create } from 'zustand'
import { API_MODE, ApiError, configureClient } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CurrentUser, Role } from '@/shared/api/types'
import { ErrorBox, Loading } from '@/shared/ui/kit'
import { accessToken, checkSession, isAuthenticated, login, logout, refresh } from './oidc'

export type Area = 'agency' | 'brand' | 'fleet' | 'driver' | 'installer' | 'admin'

export const AREA_ROLES: Record<Area, Role[]> = {
  agency: ['AGENCY_ADMIN', 'AGENCY_USER'],
  brand: ['ADVERTISER_USER'],
  fleet: ['FLEET_MANAGER'],
  driver: ['FLEET_DRIVER', 'INDEPENDENT_DRIVER'],
  installer: ['INSTALLER'],
  admin: ['PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE'],
}

export function homePath(user: CurrentUser): string {
  const r = user.roles
  if (r.some((x) => AREA_ROLES.agency.includes(x))) return '/agency'
  if (r.includes('ADVERTISER_USER')) return '/brand'
  if (r.includes('FLEET_MANAGER')) return '/fleet'
  if (r.some((x) => AREA_ROLES.driver.includes(x))) return '/driver'
  if (r.includes('INSTALLER')) return '/installer'
  return '/admin'
}

export const hasAnyRole = (user: CurrentUser | undefined, roles: Role[]) => !!user && user.roles.some((r) => roles.includes(r))

export const useSessionFlag = create<{ expired: boolean; setExpired: (v: boolean) => void }>((set) => ({
  expired: false,
  setExpired: (expired) => set({ expired }),
}))

/** A pessoa autenticada. No modo http, sem sessão no Keycloak não chama a API (fica sem dados). */
export function useMe() {
  return useQuery({
    queryKey: qk.me,
    queryFn: endpoints.me,
    enabled: API_MODE !== 'http' || isAuthenticated(),
    retry: false,
    staleTime: 5 * 60_000,
  })
}

/**
 * /login e /cadastro (modo http): os tokens só vivem em memória, por isso depois de recarregar ou de escrever o
 * endereço a pessoa parece não ter sessão. Ao abrir a tela, verifica uma vez em silêncio a sessão do Keycloak e,
 * com sessão, leva para a área do papel. Não verifica de novo quando a página volta dessa verificação
 * (`sessionChecked`) nem depois de terminar a sessão (`?motivo=`).
 * Devolve `checking` (a verificar: mostrar «A validar sessão…») e `home` (com sessão: para onde redirecionar).
 */
export function useSessionRedirect() {
  const location = useLocation()
  const checked = !!(location.state as { sessionChecked?: boolean } | null)?.sessionChecked || new URLSearchParams(location.search).has('motivo')
  const signedIn = API_MODE === 'http' && isAuthenticated()
  const checking = API_MODE === 'http' && !signedIn && !checked
  const { data: me } = useMe()
  useEffect(() => {
    if (checking) void checkSession(location.pathname + location.search)
  }, [checking, location.pathname, location.search])
  return { checking, home: signedIn && me ? homePath(me) : null }
}

/** Depois de pedir um login novo com o segundo fator, não volta a pedir durante este tempo (evita ciclos). */
const MFA_RETRY_KEY = 'via-media.mfa-retry'
const MFA_RETRY_WINDOW_MS = 2 * 60_000

/** O `detail` do último fim de sessão por conta suspensa (com o motivo), para a página de login. */
export const END_DETAIL_KEY = 'via-media.end-detail'

/** O que fazer com cada erro de sessão ou de conta devolvido pela API (modo http). */
function handleAuthProblem(error: ApiError, qc: QueryClient) {
  switch (error.problem.code) {
    case 'invalid_token':
      // Já se tentou renovar: o login acabou (30 min sem uso, 10 h no total ou sessão terminada noutro lado).
      return logout('expirada')
    case 'account_not_provisioned':
      return logout('sem-conta')
    case 'account_suspended':
      // A API manda o motivo no `detail`: a página de login mostra-o depois de sair do Keycloak.
      try {
        sessionStorage.setItem(END_DETAIL_KEY, error.problem.detail ?? '')
      } catch {
        /* sem armazenamento: o login mostra a mensagem geral */
      }
      return logout('suspensa')
    case 'mfa_required': {
      const last = Number(sessionStorage.getItem(MFA_RETRY_KEY) ?? 0)
      if (Date.now() - last < MFA_RETRY_WINDOW_MS) return logout('segundo-fator')
      sessionStorage.setItem(MFA_RETRY_KEY, String(Date.now()))
      return void login({ prompt: 'login' })
    }
    case 'step_up_required':
      return void login({ prompt: 'login', maxAge: 0 })
    case 'account_blocked':
      // Conta bloqueada: só leitura. Recarregar o perfil mostra o aviso de conta bloqueada nas áreas.
      return void qc.invalidateQueries({ queryKey: qk.me })
  }
}

export function SessionWatcher() {
  const qc = useQueryClient()
  const setExpired = useSessionFlag((s) => s.setExpired)
  useEffect(() => {
    if (API_MODE === 'http') {
      configureClient({ authToken: accessToken, refreshToken: refresh, onAuthProblem: (error) => handleAuthProblem(error, qc) })
      return
    }
    configureClient({
      onUnauthorized: () => {
        // Só uma sessão que existia pode "expirar"; o 401 inicial de quem ainda não entrou é normal.
        if (!qc.getQueryData(qk.me)) return
        setExpired(true)
        qc.removeQueries({ queryKey: qk.me })
      },
    })
  }, [qc, setExpired])
  return null
}

/**
 * Só deixa entrar quem tem um papel da área; os outros vão para a área do seu papel.
 * No modo http, sem sessão abre o login do Keycloak e volta a esta página. Quem decide o acesso é sempre a API.
 */
export function RequireArea({ area, children }: { area: Area; children: ReactNode }) {
  const location = useLocation()
  const needsLogin = API_MODE === 'http' && !isAuthenticated()
  const { data: me, isLoading, error } = useMe()
  useEffect(() => {
    if (needsLogin) void login({ returnTo: location.pathname + location.search })
  }, [needsLogin, location.pathname, location.search])
  if (needsLogin) return <Loading label="A abrir o login…" />
  if (isLoading) return <Loading label="A validar sessão…" />
  // Erros de sessão ou de conta já estão a ser tratados (novo login ou fim de sessão); os outros mostram-se.
  if (API_MODE === 'http' && error)
    return error instanceof ApiError && (error.status === 401 || error.status === 403) ? <Loading label="A validar sessão…" /> : <ErrorBox error={error} />
  if (!me || (error instanceof ApiError && error.status === 401)) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!hasAnyRole(me, AREA_ROLES[area])) return <Navigate to={homePath(me)} replace />
  return <>{children}</>
}
