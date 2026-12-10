import { API_MODE } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import { logout as oidcLogout } from '@/shared/auth/oidc'
import { useMe } from '@/shared/auth/session'
import { useAction } from '@/shared/ui/feedback'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'

/** Estado e ações de TermsAcceptancePage. */
export function useTermsAcceptancePage() {
  const { data: me } = useMe()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [accepted, setAccepted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Depois do aceite, o perfil volta a ser lido e a área abre.
  const accept = useAction(() => endpoints.acceptLegalTerms(), { success: 'Termos aceites', invalidate: [qk.me] })
  const submit = () => {
    if (!accepted) return setError('Aceite os termos de uso e a política de privacidade para continuar.')
    setError(null)
    accept.mutate(undefined)
  }
  const toggle = (v: boolean) => {
    setAccepted(v)
    if (v) setError(null)
  }
  const logout = async () => {
    // API real: termina a sessão também no Keycloak (volta à página de login).
    if (API_MODE === 'http') return oidcLogout()
    await endpoints.logout().catch(() => null)
    qc.clear()
    navigate('/login', { replace: true })
  }
  return { me, accepted, toggle, error, submit, sending: accept.isPending, logout }
}
