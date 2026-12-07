import { API_MODE } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { Role } from '@/shared/api/types'
import { type EndReason, isAuthenticated, login } from '@/shared/auth/oidc'
import { homePath, useMe, useSessionFlag } from '@/shared/auth/session'
import { toast } from '@/shared/ui/feedback'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Car, Megaphone, ShieldCheck, Smartphone, Store, Wrench } from 'lucide-react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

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

/** Porque é que a sessão terminou (API real): vem em /login?motivo=… depois de sair do Keycloak. */
export const END_REASON: Record<EndReason, { tone: 'amber' | 'red'; title: string; text: string }> = {
  expirada: { tone: 'amber', title: 'Sessão terminada', text: 'A sessão terminou (30 minutos sem uso ou 10 horas no total). Entre novamente.' },
  'sem-conta': {
    tone: 'red',
    title: 'Conta não encontrada',
    text: 'Este acesso ainda não tem uma conta na Via Media. Se recebeu um convite, use o link do e-mail; caso contrário, contacte a Via Media.',
  },
  suspensa: { tone: 'red', title: 'Conta suspensa', text: 'A sua conta está suspensa e não pode entrar. Para saber mais, contacte a Via Media.' },
  'segundo-fator': {
    tone: 'amber',
    title: 'Falta o segundo fator',
    text: 'Esta conta exige o código de 6 dígitos do aplicativo autenticador. Entre novamente e introduza o código.',
  },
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
  // API real
  const [params] = useSearchParams()
  const location = useLocation()
  const reason = END_REASON[params.get('motivo') as EndReason] ?? null
  const from = (location.state as { from?: string } | null)?.from
  const signedIn = API_MODE === 'http' && isAuthenticated()
  const { data: me } = useMe()
  const signIn = () => void login({ returnTo: from ?? '/login' })
  return { navigate, expired, personas, enter, reason, signIn, home: signedIn && me ? homePath(me) : null }
}
