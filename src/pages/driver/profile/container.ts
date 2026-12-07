import { EMPTY_VEHICLE } from '@/components/common/VehicleFields'
import { useIndependent } from '@/components/driver/area'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { ChangeRequest, DriverProfile, VatRegime } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { toast, useAction } from '@/shared/ui/feedback'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'

export const CHANGE_TARGET: Record<ChangeRequest['target'], string> = {
  INDEPENDENT: 'Motorista independente: tenho carro próprio e trabalho numa empresa de slots',
  FLEET: 'Frota: abri a minha empresa e registo o meu carro nela',
}

export const DRIVER_IBAN: Record<'PENDING' | 'VALIDATED' | 'REJECTED', [string, 'amber' | 'green' | 'red']> = {
  PENDING: ['Pendente de aprovação da frota', 'amber'],
  VALIDATED: ['Validado pela frota', 'green'],
  REJECTED: ['Recusado pela frota', 'red'],
}

/** Estado e ações de ProfileForm. */
export function useProfileForm({ initial }: Pick<{ initial: DriverProfile }, 'initial'>) {
  const qc = useQueryClient()
  const independent = useIndependent()
  const [f, setF] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(() => endpoints.updateMyProfile(f), {
    success: 'Dados guardados',
    invalidate: [qk.me, qk.myOrg],
    onSuccess: (p) => {
      setErrors({})
      qc.setQueryData(['my-profile'], p)
    },
  })
  return { independent, f, setF, errors, setErrors, save }
}

/** Estado e ações de ChangeRequestCard. */
export function useChangeRequestCard() {
  const qk2 = ['my-change-request']
  const { data: request } = useQuery({ queryKey: qk2, queryFn: endpoints.myChangeRequest })
  const conversion = useQuery({ queryKey: ['my-conversion'], queryFn: endpoints.myConversion })
  const [becoming, setBecoming] = useState(false)
  const [target, setTarget] = useState<ChangeRequest['target']>('FLEET')
  const [note, setNote] = useState('')
  const send = useAction(() => endpoints.requestChange(target, note), {
    success: 'Pedido enviado à Via Media',
    invalidate: [qk2],
    onSuccess: () => setNote(''),
  })
  return { request, conversion, becoming, setBecoming, setTarget, note, setNote, send }
}

/** Estado e ações de BecomeIndependentModal. */
export function useBecomeIndependentModal({ onClose }: Pick<{ onClose: () => void }, 'onClose'>) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const profile = useQuery({ queryKey: ['my-profile'], queryFn: endpoints.myProfile })
  const account = useQuery({ queryKey: qk.driverAccount, queryFn: endpoints.driverAccount })
  const vehicles = useQuery({ queryKey: qk.vehicles, queryFn: endpoints.vehicles })
  const vehicle = account.data?.ownCar ? vehicles.data?.[0] : undefined
  const [f, setF] = useState({ nif: '', vatRegime: 'EXEMPT' as VatRegime, iban: '', ibanProofName: '', bringOwnCar: true, vehicle: EMPTY_VEHICLE })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const nif = f.nif || profile.data?.nif || ''
  const bring = !!vehicle && f.bringOwnCar
  const save = useAction(
    () =>
      endpoints.becomeIndependent({
        nif,
        vatRegime: f.vatRegime,
        iban: f.iban,
        ibanProofName: f.ibanProofName,
        bringOwnCar: bring,
        vehicle: bring ? null : f.vehicle,
      }),
    {
      onSuccess: (r) => {
        if (r.scheduled) {
          toast.success('Passagem marcada', `No fim de "${r.campaignTitle}", a conta passa a independente.`)
          void qc.invalidateQueries({ queryKey: ['my-conversion'] })
          onClose()
          return
        }
        toast.success('Já é motorista independente', 'A Via Media vai validar os dados. Envie o cartão de cidadão em Dados.')
        navigate('/driver/profile', { replace: true })
        void qc.resetQueries()
      },
    },
  )
  return { vehicle, f, setF, errors, setErrors, nif, bring, save }
}

/** Estado e ações de DriverData. */
export function useDriverData() {
  const { data: me } = useMe()
  const independent = useIndependent()
  const profile = useQuery({ queryKey: ['my-profile'], queryFn: endpoints.myProfile })
  const docs = useQuery({ queryKey: qk.documents(), queryFn: () => endpoints.documents(), refetchInterval: 4000, enabled: independent })
  const vehicles = useQuery({ queryKey: qk.vehicles, queryFn: endpoints.vehicles, enabled: independent })
  return { me, independent, profile, docs, vehicles }
}

/** Estado e ações de OwnCarCard. */
export function useOwnCarCard() {
  const account = useQuery({ queryKey: qk.driverAccount, queryFn: endpoints.driverAccount })
  const [open, setOpen] = useState(false)
  const [iban, setIban] = useState('')
  const [proofName, setProofName] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(() => endpoints.requestDriverIban(iban, proofName), {
    success: 'IBAN enviado: a frota vai conferir o comprovativo',
    invalidate: [qk.driverAccount],
    onSuccess: () => setOpen(false),
  })
  const a = account.data
  return { open, setOpen, iban, setIban, proofName, setProofName, errors, setErrors, save, a }
}
