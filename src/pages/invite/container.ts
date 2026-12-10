import { endpoints } from '@/shared/api/endpoints'
import type { DriverProfile, FleetDriverSignup, InvitationAcceptResult } from '@/shared/api/types'
import { fleetDriverInviteRequest } from '@/shared/lib/invitation'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useParams } from 'react-router'

/** Estado e ações de InvitePage. */
export function useInvitePage() {
  const { token = '' } = useParams()
  const invite = useQuery({ queryKey: ['invitation', token], queryFn: () => endpoints.invitation(token), retry: false })
  const [typed, setTyped] = useState<FleetDriverSignup | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [done, setDone] = useState<InvitationAcceptResult | null>(null)
  const contact = invite.data?.contact ?? ''
  const data: FleetDriverSignup = typed ?? { name: '', email: contact, phone: '', ownCar: false, iban: '' }
  const profile: DriverProfile = { name: data.name, email: data.email, phone: data.phone, nif: '' }
  const change = (patch: Partial<FleetDriverSignup>) => {
    const changed = Object.keys(patch).filter((k) => patch[k as keyof FleetDriverSignup] !== data[k as keyof FleetDriverSignup])
    setTyped({ ...data, ...patch })
    setErrors((all) => Object.fromEntries(Object.entries(all).filter(([k]) => !changed.includes(k))))
  }
  const setProfile = (p: DriverProfile) => change({ name: p.name, email: p.email, phone: p.phone })
  const accept = useAction(() => endpoints.acceptInvitation(token, fleetDriverInviteRequest(data)), {
    success: 'Conta criada',
    onSuccess: setDone,
  })
  return { invite, change, errors, setErrors, data, profile, setProfile, accept, done }
}
