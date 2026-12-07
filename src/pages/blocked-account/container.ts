import { API_MODE } from '@/shared/api/client'
import { logout as oidcLogout } from '@/shared/auth/oidc'
import { endpoints, qk } from '@/shared/api/endpoints'
import { useMe } from '@/shared/auth/session'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useNavigate } from 'react-router'

/** Estado e ações de BlockedAccountPage. */
export function useBlockedAccountPage() {
  const { data: me } = useMe()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const info = useQuery({ queryKey: [...qk.alerts, 'blocked'], queryFn: endpoints.blockedAccount })
  const block = info.data?.alerts.find((a) => a.kind === 'BLOCK' && a.active)
  useEffect(() => {
    if (block && !block.seenAt) void endpoints.markAlertSeen(block.id)
  }, [block])
  const logout = async () => {
    // API real: termina a sessão também no Keycloak (volta à página de login).
    if (API_MODE === 'http') return oidcLogout()
    await endpoints.logout().catch(() => null)
    qc.clear()
    navigate('/login', { replace: true })
  }
  return { me, info, block, logout }
}
