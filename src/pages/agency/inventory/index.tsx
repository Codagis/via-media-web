import type { Category } from '@/shared/api/types'
import { CATEGORY, CATEGORIES as CATS, num } from '@/shared/lib/format'
import { MapView } from '@/shared/map/MapView'
import { ComboBox } from '@/shared/ui/inputs'
import { Button, Card, CardHeader, cn, ErrorBox, Field, Loading, PageHeader, Table, Td, Th } from '@/shared/ui/kit'
import { Lock, Plus } from 'lucide-react'
import { Fragment } from 'react'
import { Link } from 'react-router'
import { useInventoryPage } from './container'
import './style.css'

export default function InventoryPage() {
  const {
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
  } = useInventoryPage()
  return (
    <>
      <PageHeader
        title="Inventário potencial"
        subtitle="Veículos ativos na rede por distrito, concelho e categoria — antes mesmo de criar a campanha."
        actions={
          <Link to={`/agency/campaigns/new?${params}`}>
            <Button icon={<Plus className="size-4" />}>Criar campanha {district ? `em ${district}` : ''}</Button>
          </Link>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-[200px_200px_1fr] sm:items-end">
        <Field label="Distrito">
          <ComboBox value={district} onChange={setDistrict} options={[{ value: '', label: 'Todos' }, ...districts]} placeholder="Escreva o distrito" />
        </Field>
        <Field label="Categoria">
          <ComboBox
            value={category}
            onChange={(v) => setCategory(v as Category | '')}
            options={[{ value: '', label: 'Todas' }, ...CATS.map((c) => ({ value: c, label: CATEGORY[c].label }))]}
          />
        </Field>
        <p className="flex items-center gap-1.5 text-[12px] text-muted sm:justify-end sm:pb-2.5">
          <Lock className="size-3.5" /> Dados agregados, atualizados a cada 15 min. Sem matrículas nem dados de motoristas.
        </p>
      </div>

      {isLoading && <Loading />}
      {error && <ErrorBox error={error} />}
      {!isLoading && !error && (
        <>
          <Card className="mb-5 overflow-hidden">
            <div className="grid md:grid-cols-[1fr_320px]">
              <div className="p-5">
                <p className="text-[12px] font-bold tracking-wide text-electric uppercase">Capacidade potencial · {region}</p>
                <p className="tabular mt-1 text-[44px] leading-none font-bold text-navy">{num(total)}</p>
                <p className="mt-2 max-w-xl text-sm text-graphite">
                  “Temos capacidade potencial para atingir <strong>{num(total)} veículos</strong> {district ? `em ${district}` : 'nesta rede'}
                  {category ? ` na categoria ${CATEGORY[category].label}` : ''}.” Nem todos aceitaram ainda a sua campanha — é a rede disponível para a
                  oferecer.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-px border-t border-line bg-line md:border-t-0 md:border-l">
                {CATS.map((c) => {
                  const v = filtered.filter((r) => r.category === c).reduce((s, r) => s + r.count, 0)
                  return (
                    <div key={c} className="bg-white p-4">
                      <div className="text-[12px] font-semibold text-muted">{CATEGORY[c].label}</div>
                      <div className="tabular text-xl font-bold">{num(v)}</div>
                      <div className="mt-0.5 line-clamp-2 text-[11px] text-muted">{CATEGORY[c].hint}</div>
                    </div>
                  )
                })}
              </div>
            </div>
          </Card>

          <div className="grid gap-5 xl:grid-cols-[1.15fr_1fr]">
            <Card className="p-3">
              <MapView points={points} className="h-[520px]" onSelect={(d) => setOpen(d)} />
            </Card>
            <Card>
              <CardHeader title="Por distrito" subtitle="Clique num distrito para ver os concelhos. Km/camp.: média por campanha dos veículos da zona." />
              <Table className="[&_table]:min-w-0">
                <thead>
                  <tr>
                    <Th>Distrito</Th>
                    {CATS.map((c) => (
                      <Th key={c} className="text-right">
                        {CATEGORY[c].label.slice(0, 4)}.
                      </Th>
                    ))}
                    <Th className="text-right">Total</Th>
                    <Th className="text-right">Km/camp.</Th>
                  </tr>
                </thead>
                <tbody>
                  {byDistrict.map(([d, r]) => (
                    <Fragment key={d}>
                      <tr onClick={() => setOpen(open === d ? null : d)} className={cn('cursor-pointer hover:bg-surface', open === d && 'bg-electric-50/50')}>
                        <Td className="font-semibold">{d}</Td>
                        {CATS.map((c) => (
                          <Td key={c} className="tabular text-right">
                            {num(r[c])}
                          </Td>
                        ))}
                        <Td className="tabular text-right font-bold">{num(r.total)}</Td>
                        <Td className="tabular text-right">{avgKm((k) => k.district === d)}</Td>
                      </tr>
                      {open === d &&
                        municipalities(d).map(([m, n]) => (
                          <tr key={d + m} className="bg-surface/60 text-[13px]">
                            <Td className="pl-8 text-graphite">{m}</Td>
                            <Td colSpan={4} />
                            <Td className="tabular text-right text-graphite">{num(n)}</Td>
                            <Td className="tabular text-right text-graphite">{avgKm((k) => k.district === d && k.municipality === m)}</Td>
                          </tr>
                        ))}
                    </Fragment>
                  ))}
                </tbody>
              </Table>
            </Card>
          </div>
        </>
      )}
    </>
  )
}
