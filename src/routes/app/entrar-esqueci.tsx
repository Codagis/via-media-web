import { KeycloakRedirect } from '@/components/auth/KeycloakRedirect'
import ForgotPasswordPage from '@/pages/forgot-password'
import { API_MODE } from '@/shared/api/client'

/** Demonstração: tela do protótipo. API real: "Esqueci a palavra-passe" do Keycloak. */
export default function EntrarEsqueciRoute() {
  return API_MODE === 'http' ? <KeycloakRedirect to="reset-password" /> : <ForgotPasswordPage />
}
