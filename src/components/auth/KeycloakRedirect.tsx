import { AuthShell } from '@/components/auth/AuthShell'
import { login } from '@/shared/auth/oidc'
import { Loading } from '@/shared/ui/kit'
import { useEffect } from 'react'

/**
 * Modo http: o login, a recuperação da palavra-passe e o segundo fator são páginas do Keycloak
 * (com a marca Via Media e o mesmo layout do AuthShell). As telas de login do front ficam só para a demonstração.
 *
 * Abre sempre o login completo (PKCE e regresso a /auth/callback), também para "Esqueci a palavra-passe":
 * o link fica na própria página de login do Keycloak. Abrir a página de recuperação diretamente, fora de um
 * pedido de login, deixava a pessoa sem caminho de volta à Via Media depois de entrar.
 */
export function KeycloakRedirect() {
  useEffect(() => {
    void login({ returnTo: '/login' })
  }, [])
  return (
    <AuthShell narrow>
      <Loading label="A abrir o login…" />
    </AuthShell>
  )
}
