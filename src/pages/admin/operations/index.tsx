import { ClearFilters, DateFilter, FilterSelect, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import type { CampaignVehicleStatus } from '@/shared/api/types'
import { CATEGORY, CV_STATUS, num } from '@/shared/lib/format'
import { Card, Empty, Loading, PageHeader, StatusBadge, Table, Td, Th } from '@/shared/ui/kit'
import { Car } from 'lucide-react'
import { useOperations } from './container'
import './style.css'

export default function Operations() {
  const {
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
  } = useOperations()
  // Cada filtro conta o que sobra com os outros filtros aplicados.
  return (
    <>
      <PageHeader title="Operação" subtitle="Todos os veículos em campanha: confirmações, instalações, desvios e substituições." />
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Matrícula, campanha, conta, motorista ou local" />
        <FilterSelect
          searchable
          label="Campanha"
          all="Todas as campanhas"
          value={campaign}
          onChange={setCampaign}
          options={campaigns.map(([value, label]) => ({ value, label, count: count('campaign', (cv) => cv.campaignId === value) }))}
        />
        <FilterSelect
          searchable
          label="Conta"
          all="Todas as contas"
          value={org}
          onChange={setOrg}
          options={orgs.map(([value, label]) => ({ value, label, count: count('org', (cv) => cv.orgId === value) }))}
        />
        <FilterSelect
          searchable
          label="Motorista"
          all="Todos os motoristas"
          value={driver}
          onChange={setDriver}
          options={[
            ...drivers.map((n) => ({ value: n, label: n, count: count('driver', (cv) => cv.driverName === n) })),
            { value: '-', label: 'Sem motorista', count: count('driver', (cv) => !cv.driverName) },
          ]}
        />
        <FilterSelect
          searchable
          label="Local"
          all="Todos os locais"
          value={zone}
          onChange={setZone}
          options={zones.map((z) => ({ value: z, label: z, count: count('zone', (cv) => cv.zone === z) }))}
        />
        <DateFilter f={when} dates={data.map((cv) => cv.slot.date)} label="Instalação" />
        <FilterSelect
          label="Estado"
          all="Todos os estados"
          value={status}
          onChange={setStatus}
          options={(Object.keys(CV_STATUS) as CampaignVehicleStatus[])
            .filter((k) => data.some((x) => x.status === k))
            .map((k) => ({ value: k, label: CV_STATUS[k][0], count: count('status', (x) => x.status === k) }))}
        />
        <ClearFilters show={filtered} onClear={clear} />
      </ListToolbar>
      {!isLoading && !data.length ? (
        <Card>
          <Empty title="Sem veículos em campanha" icon={<Car className="size-5" />}>
            Os veículos aparecem aqui quando entram numa campanha.
          </Empty>
        </Card>
      ) : !isLoading && !list.length ? (
        <NoResults onClear={clear} />
      ) : (
        <Card>
          {isLoading ? (
            <Loading />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Matrícula</Th>
                  <Th>Campanha</Th>
                  <Th>Conta</Th>
                  <Th>Local</Th>
                  <Th>Instalação</Th>
                  <Th>Estado</Th>
                  <Th className="text-right">Km</Th>
                </tr>
              </thead>
              <tbody>
                {list.map((cv) => (
                  <tr key={cv.id}>
                    <Td className="font-semibold">
                      {cv.plate}
                      <span className="block text-[12px] font-normal text-muted">{CATEGORY[cv.category].label}</span>
                    </Td>
                    <Td>{cv.campaignTitle}</Td>
                    <Td>
                      {cv.orgName}
                      <span className="block text-[12px] text-muted">{cv.driverName ?? '—'}</span>
                    </Td>
                    <Td className="text-[13px]">{cv.zone || '—'}</Td>
                    <Td className="whitespace-nowrap">
                      {cv.slot.date} {cv.slot.time}
                    </Td>
                    <Td>
                      <StatusBadge map={CV_STATUS} value={cv.status} />
                    </Td>
                    <Td className="tabular text-right">{num(cv.kmTotal)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}
    </>
  )
}
