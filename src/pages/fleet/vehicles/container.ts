import { useSearch } from '@/components/common/listTools'
import { EMPTY_VEHICLE } from '@/components/common/VehicleFields'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { Vehicle } from '@/shared/api/types'
import { toast, useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

export const FREE_CV = ['COMPLETED', 'RELEASED', 'NO_SHOW', 'REJECTED_DAMAGE']

export const VEHICLE_CSV_TEMPLATE =
  'matricula;marca;modelo;ano;carrocaria;distrito;concelho\nDD-11-EE;Toyota;Corolla;2021;Sedan;Lisboa;Sintra\nDD-22-FF;Tesla;Model 3;2022;Sedan;Lisboa;Oeiras'

/** Estado e ações de VehiclesPage. */
export function useVehiclesPage() {
  const { data = [], isLoading } = useQuery({ queryKey: qk.vehicles, queryFn: endpoints.vehicles })
  const cvs = useQuery({ queryKey: qk.cvs, queryFn: () => endpoints.campaignVehicles() })
  const [add, setAdd] = useState(false)
  const [imp, setImp] = useState(false)
  const [open, setOpen] = useState<Vehicle | null>(null)
  const search = useSearch()
  const [state, setState] = useState<'ACTIVE' | 'PENDING_DOCS' | ''>('')
  const [use, setUse] = useState<'FREE' | 'BUSY' | ''>('')
  const currentOf = (v: Vehicle) => cvs.data?.find((cv) => cv.vehicleId === v.id && !FREE_CV.includes(cv.status))
  const found = data.filter((v) => search.match(v.plate, v.brand, v.model, v.driverName, v.municipality))
  const list = found.filter(
    (v) => (!state || (state === 'ACTIVE' ? v.status === 'ACTIVE' : v.status !== 'ACTIVE')) && (!use || (use === 'BUSY') === !!currentOf(v)),
  )
  return { data, isLoading, add, setAdd, imp, setImp, open, setOpen, search, state, setState, use, setUse, currentOf, found, list }
}

/** Estado e ações de VehicleModal. */
export function useVehicleModal({ vehicle: v }: Pick<{ vehicle: Vehicle; onClose: () => void }, 'vehicle'>) {
  const docs = useQuery({ queryKey: qk.documents(v.id), queryFn: () => endpoints.documents(v.id), refetchInterval: 4000 })
  const drivers = useQuery({ queryKey: qk.drivers, queryFn: endpoints.drivers })
  const assign = useAction((driverId: string | null) => endpoints.assignDriver(v.id, driverId, v.version), {
    success: 'Motorista atribuído',
    invalidate: [qk.vehicles, qk.drivers],
  })
  return { docs, drivers, assign }
}

/** Estado e ações de AddVehicleModal. */
export function useAddVehicleModal({ onClose }: Pick<{ open: boolean; onClose: () => void }, 'onClose'>) {
  const [f, setF] = useState(EMPTY_VEHICLE)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const create = useAction(() => endpoints.createVehicle({ ...f, plate: f.plate.toUpperCase() }), {
    success: 'Veículo registado: a Via Media vai conferir o certificado de matrícula',
    invalidate: [qk.vehicles],
    onSuccess: () => {
      setF(EMPTY_VEHICLE)
      onClose()
    },
  })
  return { f, setF, errors, setErrors, create }
}

/** Estado e ações de ImportModal. */
export function useImportModal({ onClose }: Pick<{ open: boolean; onClose: () => void }, 'onClose'>) {
  const [csv, setCsv] = useState(VEHICLE_CSV_TEMPLATE)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      const { jobId } = await endpoints.importVehicles(csv)
      toast.info('Importação em curso', 'O ficheiro é processado em segundo plano (202 Accepted).')
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 600))
        const job = await endpoints.job(jobId)
        if (job.status !== 'RUNNING') {
          toast.success(`${job.result?.created ?? 0} veículos importados`, job.result?.errors.length ? job.result.errors.join(' · ') : undefined)
          break
        }
      }
      onClose()
    } catch (e) {
      toast.fromError(e)
    } finally {
      setBusy(false)
    }
  }
  return { csv, setCsv, busy, run }
}
