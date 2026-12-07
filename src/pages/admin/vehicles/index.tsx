import { ClearFilters, FilterSelect, HowItWorks, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { ApiError } from '@/shared/api/client'
import type { AdminVehicleRow, CatalogExtra, OrgType, UberCategory, VehicleRequest, VehicleStatus } from '@/shared/api/types'
import { deviceNow } from '@/shared/lib/clock'
import { CATEGORIES, CATEGORY, CV_STATUS, date, dateTime, ORG_TYPE } from '@/shared/lib/format'
import {
  allModels,
  catalogCsvTemplate,
  catalogToCsv,
  inUberList,
  MAX_AGE,
  oldestYear,
  parseCatalogCsv,
  UBER_CATS,
  vehicleBrands,
} from '@/shared/lib/vehicleCatalog'
import { downloadBlob } from '@/shared/lib/zip'
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Empty,
  Field,
  Input,
  Loading,
  Modal,
  Notice,
  PageHeader,
  Stat,
  StatusBadge,
  Table,
  Tabs,
  Td,
  Th,
} from '@/shared/ui/kit'
import { CalendarClock, Car, CarFront, Check, CircleCheck, FileDown, FileSpreadsheet, FileWarning, Megaphone, Pencil, Plus, Upload } from 'lucide-react'
import { type ReactNode } from 'react'
import { Link } from 'react-router'
import {
  CAT_LINE,
  MONTH,
  useAllVehicles,
  useImportModal,
  useModelList,
  useModelModal,
  useModelRequests,
  useRequestModal,
  useVehicleCatalogPage,
  VEHICLE_STATE,
} from './container'
import './style.css'

export default function VehicleCatalogPage() {
  const { tab, setTab, requests, pending } = useVehicleCatalogPage()
  return (
    <>
      <PageHeader title="Veículos e modelos" subtitle="Todos os carros registados, os modelos por incluir e a lista de modelos aceites." />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'all', label: 'Todos os veículos' },
          { id: 'requests', label: 'Modelos por incluir', count: pending },
          { id: 'models', label: 'Modelos' },
        ]}
      />
      {tab === 'all' ? <AllVehicles /> : tab === 'requests' ? <ModelRequests requests={requests.data} loading={requests.isLoading} /> : <ModelList />}
    </>
  )
}

function AllVehicles() {
  const { navigate, data, isLoading, search, org, setOrg, driver, setDriver, brand, setBrand, category, setCategory, state, setState } = useAllVehicles()
  if (isLoading) return <Loading />
  const found = data.filter((v) => search.match(v.plate, v.brand, v.model, v.orgName, v.driverName, v.municipality, v.campaign?.title))
  // Cada filtro conta o que sobra com os outros filtros aplicados.
  const keep = (v: AdminVehicleRow, skip?: string) =>
    (skip === 'org' || !org || v.orgId === org) &&
    (skip === 'driver' || !driver || (driver === '-' ? !v.driverName : v.driverName === driver)) &&
    (skip === 'brand' || !brand || v.brand === brand) &&
    (skip === 'category' || !category || v.categories.includes(category)) &&
    (skip === 'state' || !state || (state === 'IN_CAMPAIGN' ? !!v.campaign : v.status === state))
  const list = found.filter((v) => keep(v))
  const count = (skip: string, test: (v: AdminVehicleRow) => boolean) => found.filter((v) => keep(v, skip) && test(v)).length
  const orgs = [...new Map(data.map((v) => [v.orgId, v])).values()].sort((a, b) => a.orgName.localeCompare(b.orgName, 'pt'))
  const drivers = [...new Set(data.map((v) => v.driverName).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'pt'))
  const brands = [...new Set(data.map((v) => v.brand))].sort((a, b) => a.localeCompare(b, 'pt'))
  const clear = () => {
    search.setQ('')
    setOrg('')
    setDriver('')
    setBrand('')
    setCategory('')
    setState('')
  }
  const docsPending = data.filter((v) => v.status === 'PENDING_DOCS').length
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Veículos" value={data.length} sub={`${orgs.length} contas`} icon={<Car className="size-4" />} />
        <Stat
          label="Ativos"
          value={data.filter((v) => v.status === 'ACTIVE').length}
          sub="documentos aprovados"
          icon={<CircleCheck className="size-4" />}
          tone="green"
        />
        <Stat
          label="Documentos pendentes"
          value={docsPending}
          sub="ainda não podem entrar em campanhas"
          icon={<FileWarning className="size-4" />}
          tone={docsPending ? 'amber' : 'green'}
        />
        <Stat label="Em campanha" value={data.filter((v) => v.campaign).length} sub="agora" icon={<Megaphone className="size-4" />} />
      </div>
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Matrícula, marca, modelo, conta ou motorista" />
        <FilterSelect
          searchable
          label="Conta"
          all="Todas as contas"
          value={org}
          onChange={setOrg}
          options={orgs.map((o) => ({ value: o.orgId, label: o.orgName, count: count('org', (v) => v.orgId === o.orgId) }))}
        />
        <FilterSelect
          searchable
          label="Motorista"
          all="Todos os motoristas"
          value={driver}
          onChange={setDriver}
          options={[
            ...drivers.map((n) => ({ value: n, label: n, count: count('driver', (v) => v.driverName === n) })),
            { value: '-', label: 'Sem motorista', count: count('driver', (v) => !v.driverName) },
          ]}
        />
        <FilterSelect
          searchable
          label="Marca"
          all="Todas as marcas"
          value={brand}
          onChange={setBrand}
          options={brands.map((b) => ({ value: b, label: b, count: count('brand', (v) => v.brand === b) }))}
        />
        <FilterSelect
          label="Categoria"
          all="Todas as categorias"
          value={category}
          onChange={setCategory}
          options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY[c].label, count: count('category', (v) => v.categories.includes(c)) }))}
        />
        <FilterSelect
          label="Estado"
          all="Todos os estados"
          value={state}
          onChange={setState}
          options={[
            ...(Object.keys(VEHICLE_STATE) as VehicleStatus[]).map((s) => ({
              value: s,
              label: VEHICLE_STATE[s][0],
              count: count('state', (v) => v.status === s),
            })),
            { value: 'IN_CAMPAIGN' as const, label: 'Em campanha', count: count('state', (v) => !!v.campaign) },
          ]}
        />
        <ClearFilters show={search.active || !!(org || driver || brand || category || state)} onClear={clear} />
      </ListToolbar>
      <Card>
        {!data.length ? (
          <Empty title="Sem veículos registados" icon={<Car className="size-5" />}>
            Os carros aparecem aqui quando uma frota ou um motorista independente os regista.
          </Empty>
        ) : !list.length ? (
          <NoResults card={false} onClear={clear} />
        ) : (
          <Table className="[&_table]:min-w-[980px]">
            <thead>
              <tr>
                <Th>Veículo</Th>
                <Th>Conta</Th>
                <Th>Motorista</Th>
                <Th>Categorias</Th>
                <Th>Documentos</Th>
                <Th>Campanha</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((v) => (
                <tr key={v.id} className="cursor-pointer hover:bg-surface" onClick={() => navigate(`/admin/users/${v.orgId}`)} title="Abrir a conta">
                  <Td className="font-semibold">
                    <span className="tabular">{v.plate}</span>
                    <span className="block text-[12px] font-normal text-muted">
                      {v.brand} {v.model} · {v.year} · {v.municipality}
                    </span>
                  </Td>
                  <Td className="text-[13px]">
                    {v.orgName}
                    <span className="block text-[12px] text-muted">{ORG_TYPE[v.orgType as OrgType]}</span>
                  </Td>
                  <Td className="text-[13px]">{v.driverName ?? <span className="text-muted">Sem motorista</span>}</Td>
                  <Td className="text-[12px]">{v.categories.map((c) => CATEGORY[c].label).join(', ') || '—'}</Td>
                  <Td>
                    <StatusBadge map={VEHICLE_STATE} value={v.status} />
                    {v.docs.toReview > 0 ? (
                      <Link to="/admin/documents" onClick={(e) => e.stopPropagation()} className="mt-1 block text-[12px] font-semibold text-electric">
                        {v.docs.toReview === 1 ? '1 por rever' : `${v.docs.toReview} por rever`}
                      </Link>
                    ) : (
                      <span className="mt-1 block text-[12px] text-muted">
                        {v.docs.approved} de {v.docs.total} aprovados
                        {v.docs.rejected ? ` · ${v.docs.rejected} recusado${v.docs.rejected === 1 ? '' : 's'}` : ''}
                      </span>
                    )}
                  </Td>
                  <Td className="text-[13px]">
                    {v.campaign ? (
                      <>
                        <span className="block max-w-[220px] truncate" title={v.campaign.title}>
                          {v.campaign.title}
                        </span>
                        <span className="mt-1 block">
                          <StatusBadge map={CV_STATUS} value={v.campaign.status} />
                        </span>
                      </>
                    ) : (
                      <span className="text-muted">Livre</span>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  )
}

function ModelRequests({ requests, loading }: { requests?: VehicleRequest[]; loading: boolean }) {
  const { open, setOpen, search, found, pending, done } = useModelRequests({ requests })
  return (
    <>
      <HowItWorks>
        <p>
          Aqui não estão carros, estão modelos. Quem regista um carro escolhe a marca e o modelo da lista da Uber; quando o modelo não está lá, pede para o
          incluir.
        </p>
        <p>
          Ao incluir, indique a partir de que ano o modelo faz cada categoria. Quem pediu é avisado e pode registar o carro, que depois envia os documentos para
          Documentos.
        </p>
      </HowItWorks>
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Marca, modelo ou quem pediu" />
      </ListToolbar>
      {search.active && !found.length && <NoResults onClear={() => search.setQ('')} />}
      <Card className="mb-5">
        <CardHeader title="Por incluir" subtitle="Frotas e motoristas que não encontraram a marca ou o modelo na lista." />
        {loading ? (
          <Loading />
        ) : pending.length ? (
          <ul className="divide-y divide-line">
            {pending.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[13px]">
                <span className="min-w-0">
                  <span className="block font-semibold text-navy">
                    {r.brand} {r.model}
                    {r.year ? ` · ${r.year}` : ''}
                  </span>
                  <span className="text-muted">
                    {r.orgName} · {r.requestedBy} · {dateTime(r.createdAt)}
                    {r.note ? ` · ${r.note}` : ''}
                  </span>
                </span>
                <Button size="sm" onClick={() => setOpen(r)}>
                  Analisar
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="Sem modelos por incluir" icon={<CircleCheck className="size-5" />} />
        )}
      </Card>
      {done.length > 0 && (
        <Card>
          <CardHeader title="Tratados" />
          <ul className="divide-y divide-line">
            {done.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[13px]">
                <span>
                  <span className="font-semibold">
                    {r.brand} {r.model}
                    {r.year ? ` · ${r.year}` : ''}
                  </span>{' '}
                  <span className="text-muted">· {r.orgName}</span>
                </span>
                {r.status === 'ADDED' ? (
                  <Badge tone="green">Incluído{r.categories.length ? `: ${r.categories.map((c) => CATEGORY[c].label).join(', ')}` : ''}</Badge>
                ) : (
                  <Badge tone="neutral">Recusado</Badge>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {open && <RequestModal r={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function AgeRule() {
  return (
    <Notice tone="blue" title="Idade máxima do carro">
      Cada modelo diz que categorias faz, como na lista da Uber. Nas campanhas, Comfort e Black contam os dois como Premium. A idade conta à parte e é igual
      para todas: até {MAX_AGE} anos (carros de {oldestYear()} ou mais novos). Um carro mais velho já não faz nenhuma categoria.
    </Notice>
  )
}

function CategoryChecks({ value, onChange }: { value: UberCategory[]; onChange: (v: UberCategory[]) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {UBER_CATS.map(({ key: c, label, hint }) => (
        <Checkbox
          key={c}
          checked={value.includes(c)}
          onChange={(on) => onChange(on ? UBER_CATS.map((x) => x.key).filter((x) => x === c || value.includes(x)) : value.filter((x) => x !== c))}
          label={label}
          description={hint}
        />
      ))}
    </div>
  )
}

function ModelList() {
  const { catalog, updated, search, origin, setOrigin, limit, setLimit, editing, setEditing, importing, setImporting, file } = useModelList()
  if (catalog.isLoading) return <Loading />
  const due = catalog.data ? Date.parse(catalog.data.updatedAt) + MONTH : 0
  const late = deviceNow() >= due
  const extra = catalog.data?.extra ?? []
  const isExtra = (m: CatalogExtra) => extra.some((x) => x.brand === m.brand && x.model === m.model)
  const all = allModels()
  const found = all.filter((m) => search.match(m.brand, m.model, `${m.brand} ${m.model}`) && (!origin || (origin === 'VIA_MEDIA') === isExtra(m)))
  const read = (f: File | undefined) => {
    if (!f) return
    const reader = new FileReader()
    reader.onload = () => setImporting({ name: f.name, ...parseCatalogCsv(String(reader.result ?? '')) })
    reader.readAsText(f, 'utf-8')
  }
  return (
    <>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat
          label="Última atualização"
          value={date(catalog.data?.updatedAt)}
          sub={late ? 'Já passou um mês: atualize a lista' : `Próxima até ${date(new Date(due).toISOString())}`}
          icon={<CalendarClock className="size-4" />}
          tone={late ? 'amber' : 'green'}
        />
        <Stat label="Modelos aceites" value={all.length} sub={`${vehicleBrands().length} marcas`} icon={<Car className="size-4" />} />
        <Stat label="Incluídos ou corrigidos pela Via Media" value={extra.length} sub="além da lista da Uber" icon={<CarFront className="size-4" />} />
      </div>
      <Card className="mb-5">
        <CardHeader title="Atualização mensal" subtitle="Regra interna: atualizar a lista uma vez por mês, a partir da lista da Uber." />
        <CardBody className="space-y-3">
          <Notice tone={late ? 'amber' : 'neutral'}>
            Extraia a lista da Uber para um CSV com as colunas Marca, Modelo, Standard, Green, Plus, Comfort e Black, com "sim" nas categorias que o modelo faz
            (descarregue o modelo do CSV). Ao importar, o sistema compara com a lista atual e mostra o que é novo, o que mudou e o que deixou de vir. Só entram
            as mudanças que escolher.
          </Notice>
          <div className="flex flex-wrap gap-2">
            <input
              ref={file}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                read(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <Button icon={<Upload className="size-4" />} onClick={() => file.current?.click()}>
              Importar CSV da Uber
            </Button>
            <Button
              variant="secondary"
              icon={<FileDown className="size-4" />}
              onClick={() => downloadBlob(new Blob([catalogCsvTemplate()], { type: 'text/csv;charset=utf-8' }), 'modelo_lista_veiculos.csv')}
            >
              Modelo do CSV
            </Button>
            <Button
              variant="secondary"
              icon={<FileSpreadsheet className="size-4" />}
              onClick={() =>
                downloadBlob(new Blob([catalogToCsv(all)], { type: 'text/csv;charset=utf-8' }), `lista_modelos_${new Date().toISOString().slice(0, 10)}.csv`)
              }
            >
              Descarregar a lista atual
            </Button>
            <Button variant="ghost" loading={updated.isPending} onClick={() => updated.mutate(undefined)}>
              Marcar como atualizada hoje
            </Button>
          </div>
        </CardBody>
      </Card>
      <div className="mb-4">
        <AgeRule />
      </div>
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Marca ou modelo" />
        <FilterSelect
          label="Origem"
          all="Todas as origens"
          value={origin}
          onChange={setOrigin}
          options={[
            { value: 'UBER', label: 'Lista da Uber', count: all.filter((m) => !isExtra(m)).length },
            { value: 'VIA_MEDIA', label: 'Incluídos pela Via Media', count: extra.length },
          ]}
        />
        <Button className="sm:ml-auto" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
          Adicionar modelo
        </Button>
      </ListToolbar>
      <Card>
        {!found.length ? (
          <NoResults
            card={false}
            onClear={() => {
              search.setQ('')
              setOrigin('')
            }}
          />
        ) : (
          <>
            <Table className="[&_table]:min-w-[720px]">
              <thead>
                <tr>
                  <Th>Marca e modelo</Th>
                  {UBER_CATS.map((c) => (
                    <Th key={c.key}>{c.label}</Th>
                  ))}
                  <Th>Origem</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {found.slice(0, limit).map((x) => (
                  <tr key={`${x.brand}-${x.model}`}>
                    <Td className="font-semibold">
                      {x.brand} {x.model}
                    </Td>
                    {UBER_CATS.map(({ key: c }) => (
                      <Td key={c} className="tabular text-[13px]">
                        {x.categories.includes(c) ? <Check className="size-4 text-ok" aria-label="Sim" /> : <span className="text-muted">—</span>}
                      </Td>
                    ))}
                    <Td>
                      {isExtra(x) ? (
                        <Badge tone="blue">{inUberList(x.brand, x.model) ? 'Corrigido pela Via Media' : 'Via Media'}</Badge>
                      ) : (
                        <span className="text-[12px] text-muted">Uber</span>
                      )}
                    </Td>
                    <Td className="text-right">
                      <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(x)}>
                        Editar
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {found.length > limit && (
              <div className="border-t border-line px-5 py-3 text-center">
                <Button size="sm" variant="secondary" onClick={() => setLimit((n) => n + 100)}>
                  Mostrar mais ({found.length - limit})
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
      {editing && <ModelModal model={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {importing && <ImportModal file={importing} onClose={() => setImporting(null)} />}
    </>
  )
}

function ModelModal({ model, onClose }: { model: CatalogExtra | null; onClose: () => void }) {
  const { brand, setBrand, name, setName, cats, setCats, errors, setErrors, exists, save } = useModelModal({ model, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      title={model ? `${model.brand} ${model.model}` : 'Adicionar modelo'}
      subtitle={model ? 'Marque as categorias que o modelo faz.' : 'Para um modelo que ainda não está na lista da Uber.'}
      footer={
        <Button loading={save.isPending} onClick={() => save.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}>
          {model ? 'Guardar' : 'Incluir na lista'}
        </Button>
      }
    >
      <div className="space-y-4">
        {!model && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Marca" error={errors.brand} required>
              <Input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Ex.: Toyota" />
              {/* Sugestões próprias (a lista nativa do navegador abria escura e enorme): só as marcas que começam pelo texto. */}
              {brand.trim() && !vehicleBrands().some((b) => b.toLowerCase() === brand.trim().toLowerCase()) && (
                <span className="mt-1 flex flex-wrap gap-1">
                  {vehicleBrands()
                    .filter((b) => b.toLowerCase().startsWith(brand.trim().toLowerCase()))
                    .slice(0, 6)
                    .map((b) => (
                      <button
                        key={b}
                        type="button"
                        className="rounded-full bg-electric-50 px-2 py-0.5 text-[12px] font-semibold text-electric hover:bg-electric-100"
                        onClick={() => setBrand(b)}
                      >
                        {b}
                      </button>
                    ))}
                </span>
              )}
            </Field>
            <Field label="Modelo" error={errors.model} required>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Corolla Touring Sports" />
            </Field>
          </div>
        )}
        {exists && (
          <Notice tone="amber">Este modelo já está na lista ({CAT_LINE(exists.categories)}). Ao guardar, as categorias passam a ser as que marcar aqui.</Notice>
        )}
        <p className="text-[13px] font-semibold text-graphite">O modelo faz</p>
        <CategoryChecks value={cats} onChange={setCats} />
        {errors.categories && <p className="text-[13px] font-semibold text-red-700">{errors.categories}</p>}
        <p className="text-[12px] text-muted">
          Comfort e Black contam como Premium nas campanhas. A idade do carro conta à parte: até {MAX_AGE} anos em todas.
        </p>
      </div>
    </Modal>
  )
}

function ImportModal({ file, onClose }: { file: { name: string; rows: CatalogExtra[]; errors: string[] }; onClose: () => void }) {
  const { diff, key, picked, toggle, chosen, apply } = useImportModal({ file, onClose })
  const row = (m: CatalogExtra, detail?: ReactNode) => (
    <li key={key(m)} className="flex items-start gap-3 px-1 py-2 text-[13px]">
      <input
        type="checkbox"
        className="mt-0.5 size-4 accent-[#0876f3]"
        checked={picked.has(key(m))}
        onChange={() => toggle(key(m))}
        aria-label={`Aplicar ${m.brand} ${m.model}`}
      />
      <span>
        <strong>
          {m.brand} {m.model}
        </strong>
        <span className="block text-muted">{detail ?? CAT_LINE(m.categories)}</span>
      </span>
    </li>
  )
  return (
    <Modal
      open
      onClose={onClose}
      title="Comparar com a lista atual"
      subtitle={`${file.name}: ${file.rows.length} modelo${file.rows.length === 1 ? '' : 's'} no ficheiro`}
      footer={
        <Button disabled={!file.rows.length} loading={apply.isPending} onClick={() => apply.mutate(undefined)}>
          {chosen.length ? `Aplicar ${chosen.length} mudança${chosen.length === 1 ? '' : 's'}` : 'Marcar como atualizada (sem mudanças)'}
        </Button>
      }
    >
      <div className="space-y-4">
        {file.errors.length > 0 && (
          <Notice tone="amber">
            <strong>
              {file.errors.length} linha{file.errors.length === 1 ? '' : 's'} ignorada{file.errors.length === 1 ? '' : 's'}:
            </strong>
            <ul className="mt-1 list-disc pl-5">
              {file.errors.slice(0, 6).map((e) => (
                <li key={e}>{e}</li>
              ))}
              {file.errors.length > 6 && <li>e mais {file.errors.length - 6}.</li>}
            </ul>
          </Notice>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Novos" value={diff.added.length} />
          <Stat label="Mudaram" value={diff.changed.length} tone={diff.changed.length ? 'amber' : undefined} />
          <Stat label="Iguais" value={diff.same} />
          <Stat label="Deixaram de vir" value={diff.missing.length} tone={diff.missing.length ? 'amber' : undefined} />
        </div>
        {diff.added.length > 0 && (
          <section>
            <h3 className="text-[13px] font-semibold text-navy">Novos na lista da Uber</h3>
            <ul className="max-h-56 divide-y divide-line overflow-auto">{diff.added.map((m) => row(m))}</ul>
          </section>
        )}
        {diff.changed.length > 0 && (
          <section>
            <h3 className="text-[13px] font-semibold text-navy">Mudaram de categorias</h3>
            <ul className="max-h-56 divide-y divide-line overflow-auto">
              {diff.changed.map((c) => row(c.row, `Antes: ${CAT_LINE(c.before)} → agora: ${CAT_LINE(c.row.categories)}`))}
            </ul>
          </section>
        )}
        {diff.missing.length > 0 && (
          <section>
            <h3 className="text-[13px] font-semibold text-navy">Na lista atual, mas não no ficheiro</h3>
            <p className="mb-1 text-[12px] text-muted">
              Ficam na lista: os carros já registados não são afetados. Se a Uber deixou mesmo de aceitar algum, corrija os anos em Editar.
            </p>
            <p className="max-h-32 overflow-auto text-[13px] text-graphite">{diff.missing.map((m) => `${m.brand} ${m.model}`).join(', ')}</p>
          </section>
        )}
        {!diff.added.length && !diff.changed.length && file.rows.length > 0 && <Notice tone="green">O ficheiro é igual à lista atual.</Notice>}
      </div>
    </Modal>
  )
}

function RequestModal({ r, onClose }: { r: VehicleRequest; onClose: () => void }) {
  const { cats, setCats, note, setNote, decide } = useRequestModal({ r, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      title={`${r.brand} ${r.model}`}
      subtitle={`Pedido de ${r.orgName}${r.year ? ` para um carro de ${r.year}` : ''}`}
      footer={
        <>
          <Button
            variant="danger"
            disabled={note.trim().length < 3}
            loading={decide.isPending && decide.variables === false}
            onClick={() => decide.mutate(false)}
          >
            Recusar
          </Button>
          <Button disabled={!cats.length} loading={decide.isPending && decide.variables === true} onClick={() => decide.mutate(true)}>
            Incluir na lista
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] font-semibold text-graphite">O modelo faz</p>
        <CategoryChecks value={cats} onChange={setCats} />
        {r.year && (
          <p className="text-[12px] text-muted">
            O carro do pedido é de {r.year}: com mais de {MAX_AGE} anos já não faz nenhuma categoria.
          </p>
        )}
        <Field label="Motivo, se recusar">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: modelo comercial, não faz TVDE" />
        </Field>
      </div>
    </Modal>
  )
}
