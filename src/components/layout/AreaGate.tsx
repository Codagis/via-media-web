import BlockedAccountPage from '@/pages/blocked-account'
import { RequireArea, useMe, type Area } from '@/shared/auth/session'
import type { ReactNode } from 'react'

export function BlockedGate({ children }: { children: ReactNode }) {
  const { data: me } = useMe()
  return me?.status === 'BLOCKED' ? <BlockedAccountPage /> : <>{children}</>
}

export function AreaGate({ area, children }: { area: Area; children: ReactNode }) {
  return (
    <RequireArea area={area}>
      <BlockedGate>{children}</BlockedGate>
    </RequireArea>
  )
}
