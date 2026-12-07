import { endpoints, qk } from '@/shared/api/endpoints'
import type { AccountActivationInput } from '@/shared/api/types'
import { homePath } from '@/shared/auth/session'
import { useAction } from '@/shared/ui/feedback'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'

/** Estado e ações de ActivatePage. */
export function useActivatePage() {
  const { token = '' } = useParams()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const invite = useQuery({ queryKey: ['account-invite', token], queryFn: () => endpoints.accountInvite(token), retry: false })
  const [typed, setTyped] = useState<AccountActivationInput | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const i = invite.data
  const data = typed ?? { name: i?.name ?? '', phone: i?.phone ?? '', companyEmail: '', address: '', postalCode: '', password: '' }
  const put = (k: keyof AccountActivationInput) => (v: string) => {
    setTyped({ ...data, [k]: v })
    setErrors(({ [k]: _, ...rest }) => rest)
  }
  const set = (k: keyof AccountActivationInput) => (e: React.ChangeEvent<HTMLInputElement>) => put(k)(e.target.value)
  const activate = useAction(() => endpoints.activateAccount(token, data), {
    success: 'Conta ativada',
    onSuccess: (me) => {
      qc.clear()
      qc.setQueryData(qk.me, me)
      navigate(homePath(me), { replace: true })
    },
  })
  return { invite, errors, setErrors, i, data, put, set, activate }
}
