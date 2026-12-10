import BlockedAccountPage from '@/pages/blocked-account'
import TermsAcceptancePage from '@/pages/terms-acceptance'
import { RequireArea, useMe, type Area } from '@/shared/auth/session'
import type { ReactNode } from 'react'

/** Antes de abrir a área: o aceite de uma nova versão dos termos e, na conta bloqueada, a página só de consulta. */
export function AccountGate({ children }: { children: ReactNode }) {
  const { data: me } = useMe()
  if (me?.termsAcceptanceRequired) return <TermsAcceptancePage />
  return me?.status === 'BLOCKED' ? <BlockedAccountPage /> : <>{children}</>
}

export function AreaGate({ area, children }: { area: Area; children: ReactNode }) {
  return (
    <RequireArea area={area}>
      <AccountGate>{children}</AccountGate>
    </RequireArea>
  )
}
