import { useDateFilter, useParamState, useSearch } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CampaignVehicleStatus } from '@/shared/api/types'
import { useQuery } from '@tanstack/react-query'

/** Estado e ações de Operations. */
export function useOperations() {
  const { data = [], isLoading } = useQuery({ queryKey: [...qk.admin, 'cvs'], queryFn: endpoints.allCampaignVehicles })
  const search = useSearch()
  const [campaign, setCampaign] = useParamState('campanha')
  const [org, setOrg] = useParamState('conta')
  const [driver, setDriver] = useParamState('motorista')
  const [zone, setZone] = useParamState('zona')
  const [status, setStatus] = useParamState<CampaignVehicleStatus>('estado')
  const when = useDateFilter()
  const found = data.filter((cv) => search.match(cv.plate, cv.campaignTitle, cv.orgName, cv.driverName, cv.zone) && when.match(cv.slot.date))
  type Cv = (typeof data)[number]
  const keep = (cv: Cv, skip?: string) =>
    (skip === 'campaign' || !campaign || cv.campaignId === campaign) &&
    (skip === 'org' || !org || cv.orgId === org) &&
    (skip === 'driver' || !driver || (driver === '-' ? !cv.driverName : cv.driverName === driver)) &&
    (skip === 'zone' || !zone || cv.zone === zone) &&
    (skip === 'status' || !status || cv.status === status)
  const list = found.filter((cv) => keep(cv))
  const count = (skip: string, test: (cv: Cv) => boolean) => found.filter((cv) => keep(cv, skip) && test(cv)).length
  const uniq = <K extends string>(pairs: [K, string][]) => [...new Map(pairs).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt'))
  const campaigns = uniq(data.map((cv) => [cv.campaignId, cv.campaignTitle]))
  const orgs = uniq(data.map((cv) => [cv.orgId, cv.orgName]))
  const drivers = [...new Set(data.map((cv) => cv.driverName).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'pt'))
  const zones = [...new Set(data.map((cv) => cv.zone).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'))
  const filtered = search.active || !!(campaign || org || driver || zone || status) || when.active
  const clear = () => {
    search.setQ('')
    setCampaign('')
    setOrg('')
    setDriver('')
    setZone('')
    setStatus('')
    when.clear()
  }
  return {
    data,
    isLoading,
    search,
    campaign,
    setCampaign,
    org,
    setOrg,
    driver,
    setDriver,
    zone,
    setZone,
    status,
    setStatus,
    when,
    list,
    count,
    campaigns,
    orgs,
    drivers,
    zones,
    filtered,
    clear,
  }
}
