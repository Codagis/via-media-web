import { FilterSelect, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { DocumentsPanel } from '@/components/common/participation'
import { VehicleFields } from '@/components/common/VehicleFields'
import type { Vehicle } from '@/shared/api/types'
import { categoryNames, CV_STATUS } from '@/shared/lib/format'
import { downloadBlob } from '@/shared/lib/zip'
import { ComboBox } from '@/shared/ui/inputs'
import { Badge, Button, Card, Field, Input, Loading, Modal, PageHeader, StatusBadge, Table, Td, Textarea, Th } from '@/shared/ui/kit'
import { FileDown, FileSpreadsheet, Plus } from 'lucide-react'
import { useAddVehicleModal, useImportModal, useVehicleModal, useVehiclesPage, VEHICLE_CSV_TEMPLATE } from './container'
import './style.css'

export default function VehiclesPage() {
  const { data, isLoading, add, setAdd, imp, setImp, open, setOpen, search, state, setState, use, setUse, currentOf, found, list } = useVehiclesPage()
  return (
    <>
      <PageHeader
        title="Veículos"
        subtitle="Com todos os documentos aprovados, o veículo fica ativo e entra no inventário potencial."
        actions={
          <>
            <Button variant="secondary" icon={<FileSpreadsheet className="size-4" />} onClick={() => setImp(true)}>
              Importar CSV
            </Button>
            <Button icon={<Plus className="size-4" />} onClick={() => setAdd(true)}>
              Adicionar veículo
            </Button>
          </>
        }
      />
      {data.length > 0 && (
        <ListToolbar>
          <SearchBox value={search.q} onChange={search.setQ} placeholder="Matrícula, marca, modelo ou motorista" />
          <FilterSelect
            label="Estado"
            all="Todos os estados"
            value={state}
            onChange={setState}
            options={[
              { value: 'ACTIVE', label: 'Ativo', count: found.filter((v) => v.status === 'ACTIVE').length },
              { value: 'PENDING_DOCS', label: 'Documentos pendentes', count: found.filter((v) => v.status !== 'ACTIVE').length },
            ]}
          />
          <FilterSelect
            searchable
            label="Campanha"
            all="Livres e em campanha"
            value={use}
            onChange={setUse}
            options={[
              { value: 'FREE', label: 'Livres', count: found.filter((v) => !currentOf(v)).length },
              { value: 'BUSY', label: 'Em campanha', count: found.filter((v) => !!currentOf(v)).length },
            ]}
          />
        </ListToolbar>
      )}
      {data.length > 0 && !list.length ? (
        <NoResults
          onClear={() => {
            search.setQ('')
            setState('')
            setUse('')
          }}
        />
      ) : (
        <Card>
          {isLoading ? (
            <Loading />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Matrícula</Th>
                  <Th>Veículo</Th>
                  <Th>O carro faz</Th>
                  <Th>Zona</Th>
                  <Th>Motorista</Th>
                  <Th>Campanha</Th>
                  <Th>Estado</Th>
                </tr>
              </thead>
              <tbody>
                {list.map((v) => {
                  const current = currentOf(v)
                  return (
                    <tr key={v.id} className="cursor-pointer hover:bg-surface" onClick={() => setOpen(v)}>
                      <Td className="font-bold">{v.plate}</Td>
                      <Td>
                        {v.brand} {v.model}
                        <span className="block text-[12px] text-muted">
                          {v.year} · {v.bodyType}
                        </span>
                      </Td>
                      <Td className="text-[13px]">{categoryNames(v.categories)}</Td>
                      <Td>
                        {v.municipality}
                        <span className="block text-[12px] text-muted">{v.district}</span>
                      </Td>
                      <Td>{v.driverName ?? <span className="text-muted">—</span>}</Td>
                      <Td>{current ? <StatusBadge map={CV_STATUS} value={current.status} /> : <span className="text-muted">Livre</span>}</Td>
                      <Td>{v.status === 'ACTIVE' ? <Badge tone="green">Ativo</Badge> : <Badge tone="amber">Documentos pendentes</Badge>}</Td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
          )}
        </Card>
      )}
      <AddVehicleModal open={add} onClose={() => setAdd(false)} />
      <ImportModal open={imp} onClose={() => setImp(false)} />
      {open && <VehicleModal vehicle={data.find((v) => v.id === open.id) ?? open} onClose={() => setOpen(null)} />}
    </>
  )
}

function VehicleModal({ vehicle: v, onClose }: { vehicle: Vehicle; onClose: () => void }) {
  const { docs, drivers, assign } = useVehicleModal({ vehicle: v })
  return (
    <Modal
      open
      onClose={onClose}
      title={`${v.plate} · ${v.brand} ${v.model}`}
      subtitle={`${v.year} · faz ${categoryNames(v.categories)} · ${v.bodyType} · ${v.municipality}, ${v.district}`}
      wide
    >
      <div className="space-y-5">
        <Field label="Motorista atribuído" hint="O motorista vê só este veículo na app.">
          <ComboBox
            value={v.driverId ?? ''}
            onChange={(id) => assign.mutate(id || null)}
            disabled={assign.isPending}
            placeholder="Escreva o nome do motorista"
            options={[
              { value: '', label: 'Sem motorista' },
              ...(drivers.data ?? []).map((d) => ({
                value: d.id,
                label: d.name,
                hint: d.vehicle && d.vehicle.id !== v.id ? `tem ${d.vehicle.plate}` : undefined,
              })),
            ]}
          />
        </Field>
        <div>
          <p className="mb-1 text-sm font-bold">Documentos da viatura</p>
          <p className="mb-2 text-[12px] text-muted">
            A Via Media confere o certificado e avisa quando estiver aprovado: o veículo entra no inventário a seguir.
          </p>
          <DocumentsPanel ownerType="VEHICLE" ownerId={v.id} kinds={['CERTIFICADO_MATRICULA']} docs={docs.data ?? []} />
        </div>
      </div>
    </Modal>
  )
}

function AddVehicleModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { f, setF, errors, setErrors, create } = useAddVehicleModal({ onClose })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Adicionar veículo"
      wide
      footer={
        <Button
          loading={create.isPending}
          onClick={() =>
            create.mutate(undefined, {
              onError: (e) => setErrors((e as { fieldErrors?: Record<string, string> }).fieldErrors ?? {}),
            })
          }
        >
          Registar
        </Button>
      }
    >
      <VehicleFields value={f} onChange={setF} errors={errors} />
    </Modal>
  )
}

function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { csv, setCsv, busy, run } = useImportModal({ onClose })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Importar veículos (CSV)"
      wide
      footer={
        <Button loading={busy} onClick={run}>
          Importar
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-navy/[0.03] px-3 py-2">
          <p className="text-[13px] text-graphite">Preencha o modelo do CSV (uma linha por carro) e carregue-o aqui.</p>
          <Button
            size="sm"
            variant="secondary"
            icon={<FileDown className="size-3.5" />}
            onClick={() =>
              downloadBlob(new Blob(['﻿' + VEHICLE_CSV_TEMPLATE.replace(/\n/g, '\r\n')], { type: 'text/csv;charset=utf-8' }), 'modelo-veiculos.csv')
            }
          >
            Modelo do CSV
          </Button>
        </div>
        <Field
          label="Conteúdo do CSV"
          hint="Colunas: matrícula; marca; modelo; ano; carroçaria; distrito; concelho. As categorias vêm da lista da Uber, e o certificado de matrícula é enviado depois em cada veículo."
        >
          <Textarea value={csv} onChange={(e) => setCsv(e.target.value)} className="min-h-[160px] font-mono text-[12px]" />
        </Field>
        <Input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f) setCsv(await f.text())
          }}
        />
      </div>
    </Modal>
  )
}
