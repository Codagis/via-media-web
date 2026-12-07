import { endpoints, qk } from '@/shared/api/endpoints'
import type { InstallDefaults } from '@/shared/api/types'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

/** Estado e ações de SettingsPage. */
export function useSettingsPage() {
  const { data: org, isLoading } = useQuery({ queryKey: qk.myOrg, queryFn: endpoints.myOrg })
  return { org, isLoading }
}

/** Estado e ações de SettingsForm. */
export function useSettingsForm({ initial }: Pick<{ initial: InstallDefaults }, 'initial'>) {
  const [f, setF] = useState({ ...initial, claimDays: initial.claimDays === null ? '' : String(initial.claimDays) })
  const [claimError, setClaimError] = useState<string>()
  const save = useAction(() => endpoints.updateMyOrg({ installDefaults: { ...f, claimDays: f.claimDays.trim() === '' ? null : Number(f.claimDays) } }), {
    success: 'Padrões guardados',
    invalidate: [qk.myOrg],
    onSuccess: () => setClaimError(undefined),
  })
  return { f, setF, claimError, setClaimError, save }
}
