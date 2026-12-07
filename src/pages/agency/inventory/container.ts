import { endpoints, qk } from '@/shared/api/endpoints'
import type { Category, InventoryKmRow } from '@/shared/api/types'
import { num } from '@/shared/lib/format'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

export const CENTERS: Record<string, [number, number]> = {
  Lisboa: [38.7223, -9.1393],
  Porto: [41.1579, -8.6291],
  Setúbal: [38.5244, -8.8882],
  Braga: [41.5454, -8.4265],
  Faro: [37.0194, -7.9304],
  Coimbra: [40.2033, -8.4103],
  Aveiro: [40.6405, -8.6538],
  Leiria: [39.7436, -8.8071],
}

/** Estado e ações de InventoryPage. */
export function useInventoryPage() {
  const [district, setDistrict] = useState('')
  const [category, setCategory] = useState<Category | ''>('')
  const [open, setOpen] = useState<string | null>('Lisboa')
  const { data = [], isLoading, error } = useQuery({ queryKey: qk.inventory, queryFn: () => endpoints.inventory() })
  const kmRows = useQuery({ queryKey: [...qk.inventory, 'km'], queryFn: endpoints.inventoryKm })
  const districts = useMemo(() => [...new Set(data.map((r) => r.district))].sort((a, b) => a.localeCompare(b, 'pt')), [data])
  const avgKm = (match: (r: InventoryKmRow) => boolean) => {
    const rows = (kmRows.data ?? []).filter((r) => (!category || r.category === category) && match(r))
    const participations = rows.reduce((s, r) => s + r.participations, 0)
    return participations ? num(rows.reduce((s, r) => s + r.km, 0) / participations) : '—'
  }
  const filtered = useMemo(
    () => data.filter((r) => (!district || r.district === district) && (!category || r.category === category)),
    [data, district, category],
  )
  const byDistrict = useMemo(() => {
    const m = new Map<string, Record<Category, number> & { total: number }>()
    for (const r of filtered) {
      const row = m.get(r.district) ?? { STANDARD: 0, PREMIUM: 0, GREEN: 0, PLUS: 0, total: 0 }
      row[r.category] += r.count
      row.total += r.count
      m.set(r.district, row)
    }
    return [...m.entries()].sort((a, b) => b[1].total - a[1].total)
  }, [filtered])
  const total = byDistrict.reduce((s, [, r]) => s + r.total, 0)
  const maxD = Math.max(1, ...byDistrict.map(([, r]) => r.total))
  const points = byDistrict.map(([d, r]) => ({
    id: d,
    lat: CENTERS[d]?.[0] ?? 39.5,
    lng: CENTERS[d]?.[1] ?? -8,
    weight: r.total / maxD,
    label: `${d} ${num(r.total)}`,
  }))
  const municipalities = (d: string) => {
    const m = new Map<string, number>()
    for (const r of filtered.filter((x) => x.district === d)) m.set(r.municipality, (m.get(r.municipality) ?? 0) + r.count)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }
  const region = district || 'Portugal continental'
  const params = new URLSearchParams({ ...(district && { district }), ...(category && { category }) })
  return {
    district,
    setDistrict,
    category,
    setCategory,
    open,
    setOpen,
    isLoading,
    error,
    districts,
    avgKm,
    filtered,
    byDistrict,
    total,
    points,
    municipalities,
    region,
    params,
  }
}
