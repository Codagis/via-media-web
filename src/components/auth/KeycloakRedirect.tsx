import { login, resetPasswordUrl } from '@/shared/auth/oidc'
import { Loading } from '@/shared/ui/kit'
import { useEffect } from 'react'

/**
 * Modo http: o login, a recuperação da palavra-passe e o segundo fator são páginas do Keycloak
 * (com a marca Via Media). As telas de login do front ficam só para a demonstração.
 */
export function KeycloakRedirect({ to }: { to: 'login' | 'reset-password' }) {
  useEffect(() => {
    if (to === 'reset-password') window.location.assign(resetPasswordUrl())
    else void login({ returnTo: '/login' })
  }, [to])
  return <Loading label="A abrir o login…" />
}
