import { ClearFilters, DateFilter, FilterSelect, HowItWorks, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { dateTime } from '@/shared/lib/format'
import { Button, Card, Empty, Loading, Notice, PageHeader, Table, Td, Th } from '@/shared/ui/kit'
import { ScrollText, ShieldCheck } from 'lucide-react'
import { useAudit } from './container'
import './style.css'

export default function Audit() {
  const { data, isLoading, refetch, verify, search, area, setArea, when, areaOf, found, list, areas } = useAudit()
  // A área é a primeira parte da ação (payment.issue → payment).
  return (
    <>
      <PageHeader
        title="Auditoria"
        subtitle="Tudo o que foi feito na plataforma, num registo que não se pode alterar."
        actions={
          <>
            <Button variant="secondary" onClick={() => refetch()}>
              Atualizar
            </Button>
            <Button icon={<ShieldCheck className="size-4" />} loading={verify.isPending} onClick={() => verify.mutate(undefined)}>
              Verificar integridade
            </Button>
          </>
        }
      />
      <HowItWorks>
        <p>O registo é só de inserção: cada linha guarda o hash da anterior, por isso alterar um registo quebra a cadeia.</p>
        <p>Verificar integridade confere a cadeia toda e diz em que registo quebrou, se quebrou.</p>
      </HowItWorks>
      {verify.data && (
        <Notice tone={verify.data.ok ? 'green' : 'red'} className="mb-4">
          {verify.data.ok ? `Cadeia íntegra: ${verify.data.checked} registos.` : `Cadeia quebrada no registo #${verify.data.brokenAt}.`}
        </Notice>
      )}
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Quem, ação ou recurso" />
        <FilterSelect
          label="Área"
          all="Todas as áreas"
          value={area}
          onChange={setArea}
          options={areas.map((a) => ({ value: a, label: a, count: found.filter((e) => areaOf(e.action) === a).length }))}
        />
        <DateFilter f={when} dates={data.map((e) => e.at)} />
        <ClearFilters
          show={search.active || !!area || when.active}
          onClear={() => {
            search.setQ('')
            setArea('')
            when.clear()
          }}
        />
      </ListToolbar>
      <Card>
        {isLoading ? (
          <Loading />
        ) : !data.length ? (
          <Empty title="Sem registos" icon={<ScrollText className="size-5" />} />
        ) : !list.length ? (
          <NoResults
            card={false}
            onClear={() => {
              search.setQ('')
              setArea('')
            }}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>#</Th>
                <Th>Quando</Th>
                <Th>Ator</Th>
                <Th>Ação</Th>
                <Th>Recurso</Th>
                <Th>Depois</Th>
                <Th>Hash</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.id} className="text-[13px]">
                  <Td className="tabular text-muted">{e.seq}</Td>
                  <Td className="whitespace-nowrap">{dateTime(e.at)}</Td>
                  <Td>{e.actor}</Td>
                  <Td className="font-mono text-[12px]">{e.action}</Td>
                  <Td className="max-w-[160px] truncate font-mono text-[11px] text-muted">{e.resource}</Td>
                  <Td className="max-w-[220px] truncate font-mono text-[11px] text-muted">{e.after ? JSON.stringify(e.after) : '—'}</Td>
                  <Td className="font-mono text-[11px] text-muted">{e.hash.slice(0, 10)}…</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  )
}
