import { useSearch } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CampaignVehicle, CampaignVehicleStatus } from '@/shared/api/types'
import { CATEGORY } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useParams } from 'react-router'

export const CAT_COLOR = { STANDARD: '#0876F3', PREMIUM: '#014AE9', GREEN: '#0f7a55', PLUS: '#139DFC' } as const

/** Estado e ações de CampaignDashboardPage. */
export function useCampaignDashboardPage({ brand = false }: Pick<{ brand?: boolean }, 'brand'>) {
  const { id = '' } = useParams()
  const base = brand ? '/brand/campaigns' : '/agency/campaigns'
  const [showContract, setShowContract] = useState(false)
  const dash = useQuery({ queryKey: qk.dashboard(id), queryFn: () => endpoints.dashboard(id), refetchInterval: 60_000 })
  const positions = useQuery({ queryKey: qk.positions(id), queryFn: () => endpoints.positions(id), refetchInterval: 60_000 })
  const cvs = useQuery({ queryKey: [...qk.cvs, id], queryFn: () => endpoints.campaignVehicles(id) })
  const cancel = useAction(() => endpoints.cancelCampaign(id), { success: 'Campanha cancelada', invalidate: [qk.campaigns, qk.dashboard(id)] })
  const [photosOf, setPhotosOf] = useState<string | null>(null)
  return { base, showContract, setShowContract, dash, positions, cvs, cancel, photosOf, setPhotosOf }
}

/** Estado e ações de PlatePhotos. */
export function usePlatePhotos({ campaignId, plate }: Pick<{ campaignId: string; plate: string; onClose: () => void }, 'campaignId' | 'plate'>) {
  const photos = useQuery({ queryKey: ['campaign-photos', campaignId, plate], queryFn: () => endpoints.campaignPhotos(campaignId, plate) })
  return { photos }
}

/** Estado e ações de CampaignVehicles. */
export function useCampaignVehicles({ list }: Pick<{ list: CampaignVehicle[]; km: boolean }, 'list'>) {
  const search = useSearch()
  const [status, setStatus] = useState<CampaignVehicleStatus | ''>('')
  const found = list.filter((v) => search.match(v.plate, CATEGORY[v.category].label))
  const shown = found.filter((v) => !status || v.status === status)
  const statuses = [...new Set(list.map((v) => v.status))]
  return { search, status, setStatus, found, shown, statuses }
}
