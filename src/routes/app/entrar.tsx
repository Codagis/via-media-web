import { KeycloakRedirect } from '@/components/auth/KeycloakRedirect'
import AccountLoginPage from '@/pages/account-login'
import { API_MODE } from '@/shared/api/client'

/** Demonstração: tela de login do protótipo. API real: login do Keycloak. */
export default function EntrarRoute() {
  return API_MODE === 'http' ? <KeycloakRedirect to="login" /> : <AccountLoginPage />
}
