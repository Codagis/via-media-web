import { useSearch } from '@/components/common/listTools'
import { useJobs } from '@/components/installer/area'
import type { InstallerJob } from '@/shared/api/types'
import { useState } from 'react'
import { useParams } from 'react-router'

/** Estado e ações de Plates. */
export function usePlates({ done }: Pick<{ done: boolean }, 'done'>) {
  const { agency = '', campaign = '' } = useParams()
  const { jobs, isLoading } = useJobs(done)
  const [tab, setTab] = useState<'INSTALL' | 'REMOVAL'>('INSTALL')
  const search = useSearch()
  const rows = jobs.filter((j) => j.campaign.id === campaign)
  const hasRemoval = rows.some((j) => j.type === 'REMOVAL')
  const active = hasRemoval ? tab : 'INSTALL'
  const list = rows.filter((j) => j.type === active && search.match(j.campaignVehicle.plate, j.campaignVehicle.driverName, j.campaignVehicle.orgName))
  return { agency, isLoading, tab, setTab, search, rows, hasRemoval, list }
}

/** Estado e ações de DoneBadge. */
export function useDoneBadge({ job: j }: Pick<{ job: InstallerJob }, 'job'>) {
  const status = j.campaignVehicle.status
  return { status }
}

/** Estado e ações de JobCard. */
export function useJobCard({ job: j }: Pick<{ job: InstallerJob }, 'job'>) {
  const cv = j.campaignVehicle
  return { cv }
}
