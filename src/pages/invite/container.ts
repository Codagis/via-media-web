import { EMPTY_DRIVER_DATA } from '@/components/common/DriverDataFields'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { FleetDriverSignup } from '@/shared/api/types'
import { homePath } from '@/shared/auth/session'
import { useAction } from '@/shared/ui/feedback'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'

/** Estado e ações de InvitePage. */
export function useInvitePage() {
  const { token = '' } = useParams()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const invite = useQuery({ queryKey: ['invitation', token], queryFn: () => endpoints.invitation(token), retry: false })
  const [typed, setTyped] = useState<FleetDriverSignup | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const contact = invite.data?.contact ?? ''
  const data: FleetDriverSignup = typed ?? { ...EMPTY_DRIVER_DATA, email: contact, ownCar: false, iban: '', ibanProofName: '' }
  const accept = useAction(() => endpoints.acceptInvitation(token, data), {
    success: 'Conta criada',
    onSuccess: (me) => {
      qc.clear()
      qc.setQueryData(qk.me, me)
      navigate(homePath(me), { replace: true })
    },
  })
  return { invite, setTyped, errors, setErrors, data, accept }
}
