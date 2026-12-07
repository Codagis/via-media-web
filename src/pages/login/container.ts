import { API_MODE } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { Role } from '@/shared/api/types'
import { homePath, useSessionFlag } from '@/shared/auth/session'
import { toast } from '@/shared/ui/feedback'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Car, Megaphone, ShieldCheck, Smartphone, Store, Wrench } from 'lucide-react'
import { useNavigate } from 'react-router'

export const ICON: Partial<Record<Role, typeof Car>> = {
  AGENCY_ADMIN: Megaphone,
  ADVERTISER_USER: Store,
  FLEET_MANAGER: Building2,
  INDEPENDENT_DRIVER: Car,
  FLEET_DRIVER: Smartphone,
  INSTALLER: Wrench,
  PLATFORM_ADMIN: ShieldCheck,
  PLATFORM_OPS: ShieldCheck,
  PLATFORM_FINANCE: ShieldCheck,
}

/** Estado e ações de LoginPage. */
export function useLoginPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const expired = useSessionFlag((s) => s.expired)
  const setExpired = useSessionFlag((s) => s.setExpired)
  const personas = useQuery({ queryKey: ['personas'], queryFn: endpoints.personas, enabled: API_MODE === 'mock' })
  const enter = async (userId: string) => {
    try {
      const me = await endpoints.mockLogin(userId)
      qc.clear()
      qc.setQueryData(qk.me, me)
      setExpired(false)
      navigate(homePath(me), { replace: true })
    } catch (e) {
      toast.fromError(e)
    }
  }
  return { navigate, expired, personas, enter }
}
