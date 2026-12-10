import { useParamState, useSearch, useTabParam } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CatalogExtra, Category, UberCategory, VehicleRequest, VehicleStatus } from '@/shared/api/types'
import { type Tone } from '@/shared/lib/format'
import { allModels, compareCatalog, UBER_CATS } from '@/shared/lib/vehicleCatalog'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

export const MONTH = 30 * 86_400_000

export const VEHICLES_QK = [...qk.admin, 'vehicles']

export const VEHICLE_STATE: Record<VehicleStatus, [string, Tone]> = {
  ACTIVE: ['Ativo', 'green'],
  PENDING_DOCS: ['Documentos pendentes', 'amber'],
  SUSPENDED: ['Suspenso', 'red'],
}

export const TABS = ['all', 'requests', 'models'] as const

export const CAT_LINE = (cats: UberCategory[]) =>
  UBER_CATS.filter((c) => cats.includes(c.key))
    .map((c) => c.label)
    .join(', ') || '—'

/** Estado e ações de VehicleCatalogPage. */
export function useVehicleCatalogPage() {
  const [tab, setTab] = useTabParam(TABS)
  const requests = useQuery({ queryKey: qk.vehicleRequests, queryFn: endpoints.vehicleRequests })
  const pending = (requests.data ?? []).filter((r) => r.status === 'PENDING').length
  return { tab, setTab, requests, pending }
}

/** Estado e ações de AllVehicles. */
export function useAllVehicles() {
  const navigate = useNavigate()
  const { data = [], isLoading } = useQuery({ queryKey: VEHICLES_QK, queryFn: endpoints.adminVehicles })
  const search = useSearch()
  const [org, setOrg] = useParamState('conta')
  const [driver, setDriver] = useParamState('motorista')
  const [brand, setBrand] = useParamState('marca')
  const [category, setCategory] = useParamState<Category>('categoria')
  const [state, setState] = useParamState<VehicleStatus | 'IN_CAMPAIGN'>('estado')
  return { navigate, data, isLoading, search, org, setOrg, driver, setDriver, brand, setBrand, category, setCategory, state, setState }
}

/** Estado e ações de ModelRequests. */
export function useModelRequests({ requests }: Pick<{ requests?: VehicleRequest[]; loading: boolean }, 'requests'>) {
  const [open, setOpen] = useState<VehicleRequest | null>(null)
  const search = useSearch()
  const found = (requests ?? []).filter((r) => search.match(r.brand, r.model, r.year, r.orgName, r.requestedBy, r.note))
  const pending = found.filter((r) => r.status === 'PENDING')
  const done = found.filter((r) => r.status !== 'PENDING')
  return { open, setOpen, search, found, pending, done }
}

/** Estado e ações de ModelList. */
export function useModelList() {
  const catalog = useQuery({ queryKey: qk.adminCatalog, queryFn: endpoints.adminVehicleCatalog })
  const updated = useAction(() => endpoints.markCatalogUpdated(), {
    success: 'Lista marcada como atualizada hoje',
    invalidate: [qk.adminCatalog, qk.catalog, qk.admin],
  })
  const search = useSearch()
  const [origin, setOrigin] = useState<'' | 'UBER' | 'VIA_MEDIA'>('')
  const [limit, setLimit] = useState(50)
  const [editing, setEditing] = useState<CatalogExtra | 'new' | null>(null)
  const [importing, setImporting] = useState<{ name: string; rows: CatalogExtra[]; errors: string[] } | null>(null)
  const file = useRef<HTMLInputElement>(null)
  return { catalog, updated, search, origin, setOrigin, limit, setLimit, editing, setEditing, importing, setImporting, file }
}

/** Estado e ações de ModelModal. */
export function useModelModal({ model, onClose }: Pick<{ model: CatalogExtra | null; onClose: () => void }, 'model' | 'onClose'>) {
  const [brand, setBrand] = useState(model?.brand ?? '')
  const [name, setName] = useState(model?.model ?? '')
  const [cats, setCats] = useState<UberCategory[]>(model?.categories ?? [])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const exists =
    !model && brand.trim() && name.trim()
      ? allModels().find((m) => m.brand.toLowerCase() === brand.trim().toLowerCase() && m.model.toLowerCase() === name.trim().toLowerCase())
      : undefined
  const save = useAction(
    () =>
      endpoints.saveCatalogModel({
        brand: brand.trim(),
        model: name.trim(),
        categories: cats,
      }),
    {
      success: model ? 'Modelo atualizado' : 'Modelo incluído: já pode ser escolhido no registo de veículos',
      invalidate: [qk.adminCatalog, qk.catalog, qk.admin],
      onSuccess: onClose,
    },
  )
  return { brand, setBrand, name, setName, cats, setCats, errors, setErrors, exists, save }
}

/** Estado e ações de ImportModal. */
export function useImportModal({
  file,
  onClose,
}: Pick<{ file: { name: string; rows: CatalogExtra[]; errors: string[] }; onClose: () => void }, 'file' | 'onClose'>) {
  const diff = useMemo(() => compareCatalog(file.rows), [file.rows])
  const key = (m: CatalogExtra) => `${m.brand}|${m.model}`
  const [picked, setPicked] = useState<Set<string>>(() => new Set([...diff.added, ...diff.changed.map((c) => c.row)].map(key)))
  const toggle = (k: string) => setPicked((s) => (s.has(k) ? new Set([...s].filter((x) => x !== k)) : new Set([...s, k])))
  const chosen = [...diff.added, ...diff.changed.map((c) => c.row)].filter((m) => picked.has(key(m)))
  const apply = useAction(() => endpoints.importCatalog(chosen), {
    success: () =>
      chosen.length
        ? `${chosen.length} mudança${chosen.length === 1 ? '' : 's'} aplicada${chosen.length === 1 ? '' : 's'}: lista atualizada hoje`
        : 'Sem mudanças: lista marcada como atualizada hoje',
    invalidate: [qk.adminCatalog, qk.catalog, qk.admin],
    onSuccess: onClose,
  })
  return { diff, key, picked, toggle, chosen, apply }
}

/** Estado e ações de RequestModal. */
export function useRequestModal({ r, onClose }: Pick<{ r: VehicleRequest; onClose: () => void }, 'r' | 'onClose'>) {
  const [cats, setCats] = useState<UberCategory[]>(['STANDARD'])
  const [note, setNote] = useState('')
  const decide = useAction((add: boolean) => endpoints.decideVehicleRequest(r.id, add, cats, note), {
    success: (x) => (x.status === 'ADDED' ? `${x.brand} ${x.model} incluído: quem pediu foi avisado` : 'Pedido recusado: quem pediu foi avisado'),
    invalidate: [qk.vehicleRequests, qk.adminCatalog, qk.catalog, qk.admin],
    onSuccess: onClose,
  })
  return { cats, setCats, note, setNote, decide }
}
