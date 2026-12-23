import { endpoints, qk } from '@/shared/api/endpoints'
import type { WhiteLabel } from '@/shared/api/types'
import { hasAnyRole, useMe } from '@/shared/auth/session'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const DEFAULT_LABEL: WhiteLabel = { logoUrl: null, primaryColor: '#0876f3', secondaryColor: '#04142d' }

/** Estado e ações de CompanyPage. */
export function useCompanyPage() {
  const { data: me } = useMe()
  // Como na API: quem não é administrador da agência recebe 403.
  const allowed = hasAnyRole(me, ['AGENCY_ADMIN'])
  const { data: org } = useQuery({ queryKey: qk.myOrg, queryFn: endpoints.myOrg, enabled: allowed })
  return { org, me, allowed }
}

/** Estado e ações de WhiteLabelCard. */
export function useWhiteLabelCard({ initial }: Pick<{ initial: WhiteLabel | null }, 'initial'>) {
  const [f, setF] = useState(initial ?? DEFAULT_LABEL)
  const save = useAction((whiteLabel: WhiteLabel | null) => endpoints.updateMyOrg({ whiteLabel }), {
    success: 'Marca branca guardada',
    invalidate: [qk.myOrg, qk.me],
  })
  return { f, setF, save }
}
