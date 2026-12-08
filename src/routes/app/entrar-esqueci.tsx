import { KeycloakRedirect } from '@/components/auth/KeycloakRedirect'
import ForgotPasswordPage from '@/pages/forgot-password'
import { API_MODE } from '@/shared/api/client'

/** Demonstração: tela do protótipo. API real: login do Keycloak, com o link "Esqueceu-se da sua palavra-passe?". */
export default function EntrarEsqueciRoute() {
  return API_MODE === 'http' ? <KeycloakRedirect /> : <ForgotPasswordPage />
}
