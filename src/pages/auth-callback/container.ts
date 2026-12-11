import { endpoints, qk } from '@/shared/api/endpoints'
import { homePath } from '@/shared/auth/session'
import { completeLogin } from '@/shared/auth/oidc'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

/** Páginas de onde não faz sentido "voltar" depois do login: segue para a área do papel. */
const ENTRY_PAGES = ['/', '/login', '/entrar', '/cadastro']

/** Estado e ações de AuthCallbackPage: conclui o login do Keycloak e abre a página certa. */
export function useAuthCallbackPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { search } = useLocation()
  const [failure, setFailure] = useState<string | null>(null)
  useEffect(() => {
    // Em desenvolvimento o React corre o efeito duas vezes: a corrida descartada não limpa a cache nem mostra o
    // CancelledError do pedido que a outra cancela.
    let active = true
    completeLogin(search)
      .then(async ({ returnTo, signedIn }) => {
        if (!active) return
        // Verificação silenciosa sem sessão: reabre a página pedida, que já não volta a verificar.
        if (!signedIn) return navigate(returnTo, { replace: true, state: { sessionChecked: true } })
        qc.clear()
        // Erros de conta (sem conta, suspensa, sem segundo fator) são tratados pela sessão: terminam ou repetem o login.
        const me = await qc.fetchQuery({ queryKey: qk.me, queryFn: endpoints.me })
        if (!active) return
        const target = ENTRY_PAGES.includes(returnTo.split('?')[0]) ? homePath(me) : returnTo
        navigate(target, { replace: true })
      })
      .catch((e: unknown) => {
        if (active && e instanceof Error && !('problem' in e)) setFailure(e.message)
      })
    return () => {
      active = false
    }
  }, [search, qc, navigate])
  return { failure }
}
