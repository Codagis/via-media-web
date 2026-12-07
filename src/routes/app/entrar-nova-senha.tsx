import NewPasswordPage from '@/pages/new-password'
import { API_MODE } from '@/shared/api/client'
import { Navigate } from 'react-router'

/** Demonstração: tela do protótipo. API real: a nova palavra-passe define-se no link do e-mail do Keycloak. */
export default function EntrarNovaSenhaRoute() {
  return API_MODE === 'http' ? <Navigate to="/login" replace /> : <NewPasswordPage />
}
