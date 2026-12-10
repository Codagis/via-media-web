import { endpoints } from '@/shared/api/endpoints'
import type { AccountActivationInput, InvitationAcceptResult } from '@/shared/api/types'
import { accountActivationRequest } from '@/shared/lib/invitation'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useParams } from 'react-router'

type ActivationField = keyof AccountActivationInput

/** Estado e ações de ActivatePage. */
export function useActivatePage() {
  const { token = '' } = useParams()
  const invite = useQuery({ queryKey: ['account-invite', token], queryFn: () => endpoints.accountInvite(token), retry: false })
  const [typed, setTyped] = useState<Required<AccountActivationInput> | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [done, setDone] = useState<InvitationAcceptResult | null>(null)
  const i = invite.data
  const data: Required<AccountActivationInput> = typed ?? {
    name: i?.name ?? '',
    phone: i?.phone ?? '',
    companyEmail: '',
    address: '',
    postalCode: '',
    district: '',
    municipality: '',
  }
  const clearErrors = (...keys: ActivationField[]) =>
    setErrors((all) => Object.fromEntries(Object.entries(all).filter(([k]) => !keys.includes(k as ActivationField))))
  const put = (k: ActivationField) => (v: string) => {
    setTyped({ ...data, [k]: v })
    clearErrors(k)
  }
  const set = (k: ActivationField) => (e: React.ChangeEvent<HTMLInputElement>) => put(k)(e.target.value)
  const place = (district: string, municipality: string) => {
    setTyped({ ...data, district, municipality })
    clearErrors('district', 'municipality')
  }
  const activate = useAction(() => endpoints.activateAccount(token, accountActivationRequest(i?.kind ?? 'TEAM', data)), {
    success: 'Conta ativada',
    onSuccess: setDone,
  })
  return { invite, errors, setErrors, i, data, put, set, place, activate, done }
}
