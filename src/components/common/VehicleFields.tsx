import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { VehicleInput } from '@/shared/api/types'
import { onlyDigits } from '@/shared/lib/fields'
import { CATEGORY, DISTRICTS, MUNICIPALITIES } from '@/shared/lib/format'
import { categoriesFor, MAX_AGE, modelCategories, modelsOf, setCatalogExtra, vehicleBrands } from '@/shared/lib/vehicleCatalog'
import { useAction } from '@/shared/ui/feedback'
import { ComboBox, DocumentSides, PlateField } from '@/shared/ui/inputs'
import { Badge, Button, Field, Input, Modal, Textarea } from '@/shared/ui/kit'
import { useQuery } from '@tanstack/react-query'
import { SearchX } from 'lucide-react'
import { useState } from 'react'

export const EMPTY_VEHICLE: VehicleInput = {
  plate: '',
  brand: '',
  model: '',
  year: 0,
  bodyType: 'Sedan',
  district: '',
  municipality: '',
  certificateFrontName: '',
  certificateBackName: '',
}

export function VehicleFields({
  value: f,
  onChange,
  errors = {},
}: {
  value: VehicleInput
  onChange: (v: VehicleInput) => void
  errors?: Record<string, string>
}) {
  // Os modelos incluídos pela Via Media a pedido das frotas também contam para as categorias.
  const catalog = useQuery({ queryKey: qk.catalog, queryFn: endpoints.vehicleCatalog, staleTime: 5 * 60_000 })
  if (catalog.data) setCatalogExtra(catalog.data.extra)
  const [asking, setAsking] = useState(false)
  // As categorias do modelo; com mais de 8 anos, o carro já não faz nenhuma.
  const categories = categoriesFor(f.brand, f.model, f.year >= 1990 ? f.year : null)
  const aged = f.year >= 1990 && !categories.length && modelCategories(f.brand, f.model).length > 0
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <PlateField label="Matrícula" value={f.plate} onChange={(plate) => onChange({ ...f, plate })} error={errors.plate} required />
      <Field label="Tipo de carroçaria" error={errors.bodyType} required>
        <ComboBox
          allowEmpty={false}
          value={f.bodyType}
          onChange={(bodyType) => onChange({ ...f, bodyType })}
          options={['Sedan', 'Hatchback', 'Carrinha', 'SUV', 'Monovolume']}
        />
      </Field>
      <Field label="Marca" error={errors.brand} required>
        <ComboBox
          value={f.brand}
          onChange={(brand) => onChange({ ...f, brand, model: '' })}
          options={vehicleBrands()}
          placeholder="Escreva ou escolha a marca"
        />
      </Field>
      <Field label="Modelo" error={errors.model} required>
        <ComboBox
          value={f.model}
          onChange={(model) => onChange({ ...f, model })}
          options={modelsOf(f.brand)}
          disabled={!f.brand}
          placeholder={f.brand ? 'Escreva ou escolha o modelo' : 'Escolha primeiro a marca'}
        />
      </Field>
      <div className="sm:col-span-2 -mt-2">
        <button type="button" className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-electric" onClick={() => setAsking(true)}>
          <SearchX className="size-3.5" /> Não encontra a marca ou o modelo? Peça a inclusão à Via Media
        </button>
      </div>
      <Field label="Ano do carro" error={errors.year} required>
        <Input
          inputMode="numeric"
          maxLength={4}
          value={f.year || ''}
          onChange={(e) => onChange({ ...f, year: Number(onlyDigits(e.target.value, 4)) })}
          placeholder="Ex.: 2021"
        />
      </Field>
      <div>
        <p className="mb-1.5 text-[13px] font-semibold text-graphite">O carro faz</p>
        {categories.length ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {categories.map((c) => (
              <Badge key={c} tone="blue">
                {CATEGORY[c].label}
              </Badge>
            ))}
          </div>
        ) : (
          <p className="pt-1 text-[12px] text-muted">
            {aged
              ? `Carro com mais de ${MAX_AGE} anos: já não faz nenhuma categoria.`
              : f.model
                ? 'Este modelo não faz nenhuma categoria da lista da Uber.'
                : 'Aparece ao escolher a marca e o modelo, conforme a lista da Uber.'}
          </p>
        )}
      </div>
      <Field label="Distrito" error={errors.district} hint="Onde o carro circula: é o que cruza com as campanhas." required>
        <ComboBox
          value={f.district}
          onChange={(district) => onChange({ ...f, district, municipality: '' })}
          options={DISTRICTS}
          placeholder="Escreva ou escolha o distrito"
        />
      </Field>
      <Field label="Concelho" error={errors.municipality} required>
        <ComboBox
          value={f.municipality}
          onChange={(municipality) => onChange({ ...f, municipality })}
          options={MUNICIPALITIES[f.district] ?? []}
          disabled={!f.district}
          placeholder={f.district ? 'Escreva ou escolha o concelho' : 'Escolha primeiro o distrito'}
        />
      </Field>
      <DocumentSides
        label="Certificado de matrícula"
        front={f.certificateFrontName}
        back={f.certificateBackName}
        onChange={(certificateFrontName, certificateBackName) => onChange({ ...f, certificateFrontName, certificateBackName })}
        error={errors.certificate}
        hint="Com o documento aprovado, o veículo entra no inventário."
        className="sm:col-span-2"
        required
      />
      {asking && <VehicleRequestModal onClose={() => setAsking(false)} initial={{ brand: f.brand, model: f.model }} />}
    </div>
  )
}

export function VehicleRequestModal({ onClose, initial }: { onClose: () => void; initial: { brand: string; model: string } }) {
  const [f, setF] = useState({ brand: initial.brand, model: initial.model, note: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const send = useAction(() => endpoints.requestVehicle({ brand: f.brand, model: f.model, note: f.note }), {
    success: 'Pedido enviado: a Via Media avisa quando o carro entrar na lista',
    invalidate: [qk.vehicleRequests],
    onSuccess: onClose,
  })
  return (
    <Modal
      open
      onClose={onClose}
      title="Pedir a inclusão de um carro"
      subtitle="A lista segue a da Uber e é atualizada todos os meses. Se o seu carro ainda não está lá, a Via Media inclui-o com as categorias certas."
      footer={
        <Button loading={send.isPending} onClick={() => send.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}>
          Enviar pedido
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Marca" error={errors.brand} required>
          <Input value={f.brand} onChange={(e) => setF((x) => ({ ...x, brand: e.target.value }))} placeholder="Ex.: BYD" />
        </Field>
        <Field label="Modelo" error={errors.model} required>
          <Input value={f.model} onChange={(e) => setF((x) => ({ ...x, model: e.target.value }))} placeholder="Ex.: Sealion 7" />
        </Field>
        <Field label="Observações (opcional)" className="sm:col-span-2">
          <Textarea value={f.note} onChange={(e) => setF((x) => ({ ...x, note: e.target.value }))} placeholder="Ex.: versão elétrica, 7 lugares" />
        </Field>
      </div>
    </Modal>
  )
}
