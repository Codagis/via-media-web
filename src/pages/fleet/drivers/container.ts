import { useSearch } from '@/components/common/listTools'
import { endpoints, qk, type DriverInput } from '@/shared/api/endpoints'
import type { User, Vehicle } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { isValidNif } from '@/shared/lib/fields'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const EMPTY_DRIVER: DriverInput = { nif: '', name: '', email: '', phone: '', vehicleId: null, ownCar: false }

export type DriverRow = User & { vehicle: Vehicle | null }

export const INVITE_STATUS: Record<'PENDING' | 'ACCEPTED' | 'DECLINED', [string, 'amber' | 'green' | 'neutral']> = {
  PENDING: ['À espera de resposta', 'amber'],
  ACCEPTED: ['Aceite', 'green'],
  DECLINED: ['Recusado', 'neutral'],
}

export const IBAN_STATUS: Record<'PENDING' | 'VALIDATED' | 'REJECTED', [string, 'amber' | 'green' | 'red']> = {
  PENDING: ['IBAN por validar', 'amber'],
  VALIDATED: ['IBAN validado', 'green'],
  REJECTED: ['IBAN recusado', 'red'],
}

export const DRIVER_CSV_TEMPLATE =
  'nif;nome;email;telefone;matricula;senha;carro_proprio\n123456789;João Pereira;joao.pereira@exemplo.pt;912345678;AA-12-BC;SenhaSegura2026;nao\n987654321;Rita Sousa;rita.sousa@exemplo.pt;913456789;;OutraSenha2026;sim'

/** Estado e ações de FleetConnections. */
export function useFleetConnections() {
  const { data } = useQuery({ queryKey: ['fleet-connections'], queryFn: endpoints.fleetConnections })
  return { data }
}

/** Estado e ações de DriverImportModal. */
export function useDriverImportModal() {
  const [csv, setCsv] = useState('')
  const [result, setResult] = useState<{ created: number; errors: string[] } | null>(null)
  const run = useAction(() => endpoints.importDrivers(csv), {
    success: (r) => (r.created ? `${r.created} motorista${r.created === 1 ? '' : 's'} cadastrado${r.created === 1 ? '' : 's'}` : 'Nenhum motorista cadastrado'),
    invalidate: [qk.drivers, qk.vehicles],
    onSuccess: setResult,
  })
  return { csv, setCsv, result, setResult, run }
}

/** Estado e ações de DriversPage. */
export function useDriversPage() {
  const { data: me } = useMe()
  const drivers = useQuery({ queryKey: qk.drivers, queryFn: endpoints.drivers })
  const vehicles = useQuery({ queryKey: qk.vehicles, queryFn: endpoints.vehicles })
  const invitations = useQuery({ queryKey: qk.invitations, queryFn: () => endpoints.invitations(me!.orgId), enabled: !!me })
  const [f, setF] = useState(EMPTY_DRIVER)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [contact, setContact] = useState('')
  const [editing, setEditing] = useState<DriverRow | null>(null)
  const [importing, setImporting] = useState(false)
  const search = useSearch()
  const [kind, setKind] = useState<'WITH_CAR' | 'NO_CAR' | 'OWN_CAR' | ''>('')
  const all = drivers.data ?? []
  const matched = all.filter((d) => search.match(d.name, d.email, d.phone, d.vehicle?.plate))
  const shown = matched.filter((d) => !kind || (kind === 'OWN_CAR' ? d.ownCar : kind === 'WITH_CAR' ? !!d.vehicle : !d.vehicle))
  const nifOk = isValidNif(f.nif)
  const lookup = useQuery({ queryKey: ['driver-lookup', f.nif], queryFn: () => endpoints.lookupDriver(f.nif), enabled: nifOk })
  const found = nifOk ? (lookup.data ?? null) : null
  const create = useAction(() => endpoints.createDriver(f), {
    success: (d) =>
      'invited' in d
        ? d.invited === 'TRANSFER'
          ? `${d.name} já tem conta noutra frota: enviámos-lhe o convite para mudar para a sua`
          : `${d.name} já é motorista independente: enviámos-lhe o convite para trabalhar com a frota`
        : d.vehicle
          ? `${d.name} cadastrado em ${d.vehicle.plate}`
          : `${d.name} cadastrado`,
    invalidate: [qk.drivers, qk.vehicles, ['fleet-connections'], ['driver-lookup']],
    onSuccess: () => {
      setF(EMPTY_DRIVER)
      setErrors({})
    },
  })
  const invite = useAction(() => endpoints.invite(me!.orgId, contact), {
    success: (i) => (i.contact ? 'Link enviado por e-mail (válido 72 h)' : 'Link criado: copie-o na lista abaixo (válido 72 h)'),
    invalidate: [qk.invitations],
    onSuccess: () => setContact(''),
  })
  return {
    drivers,
    vehicles,
    invitations,
    f,
    setF,
    errors,
    setErrors,
    contact,
    setContact,
    editing,
    setEditing,
    importing,
    setImporting,
    search,
    kind,
    setKind,
    all,
    matched,
    shown,
    nifOk,
    lookup,
    found,
    create,
    invite,
  }
}

/** Estado e ações de EditDriverModal. */
export function useEditDriverModal({ driver, onClose }: Pick<{ driver: DriverRow; vehicles: Vehicle[]; onClose: () => void }, 'driver' | 'onClose'>) {
  const [f, setF] = useState<DriverInput>({
    nif: driver.nif ?? '',
    name: driver.name,
    email: driver.email,
    phone: driver.phone,
    vehicleId: driver.vehicle?.id ?? null,
    ownCar: !!driver.ownCar,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const save = useAction(() => endpoints.updateDriver(driver.id, f), {
    success: 'Dados do motorista guardados',
    invalidate: [qk.drivers, qk.vehicles],
    onSuccess: onClose,
  })
  const decide = useAction((approve: boolean) => endpoints.decideDriverIban(driver.id, approve, note), {
    success: (d) => (d.ibanStatus === 'VALIDATED' ? 'IBAN validado' : 'IBAN recusado: o motorista foi avisado'),
    invalidate: [qk.drivers],
  })
  return { f, setF, errors, setErrors, note, setNote, save, decide }
}
