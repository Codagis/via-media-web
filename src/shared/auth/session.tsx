import { useEffect, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Navigate, useLocation } from 'react-router'
import { create } from 'zustand'
import { ApiError, configureClient } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CurrentUser, Role } from '@/shared/api/types'
import { Loading } from '@/shared/ui/kit'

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

export function useMe() {
  return useQuery({
    queryKey: qk.me,
    queryFn: endpoints.me,
    retry: false,
    staleTime: 5 * 60_000,
  })
}

export function SessionWatcher() {
  const qc = useQueryClient()
  const setExpired = useSessionFlag((s) => s.setExpired)
  useEffect(() => {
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

/** As rotas escondem telas por perfil, mas quem decide o acesso é sempre a API. */
export function RequireArea({ area, children }: { area: Area; children: ReactNode }) {
  const { data: me, isLoading, error } = useMe()
  const location = useLocation()
  if (isLoading) return <Loading label="A validar sessão…" />
  if (!me || (error instanceof ApiError && error.status === 401)) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!hasAnyRole(me, AREA_ROLES[area])) return <Navigate to={homePath(me)} replace />
  return <>{children}</>
}
