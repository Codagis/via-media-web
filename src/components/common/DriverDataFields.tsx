import type { DriverProfile, VatRegime } from '@/shared/api/types'
import { NifField, PhoneField } from '@/shared/ui/inputs'
import { cn, Field, Input } from '@/shared/ui/kit'

export const EMPTY_DRIVER_DATA: DriverProfile = { name: '', email: '', phone: '', nif: '' }

export const VAT_OPTIONS: [VatRegime, string, string][] = [
  ['EXEMPT', 'Isento de IVA', 'Recebe só o valor da campanha. Por exemplo, 70 €.'],
  ['NORMAL', 'Regime normal de IVA', 'Recebe o valor da campanha + 23% de IVA. Por exemplo, 70 € + 16,10 € = 86,10 €.'],
]

export function VatRegimeField({ value, onChange, error }: { value: VatRegime | undefined; onChange: (v: VatRegime) => void; error?: string }) {
  return (
    <div className="sm:col-span-2">
      <p className="mb-1.5 text-[13px] font-semibold text-graphite">
        Regime de IVA <span className="text-bad">*</span>
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {VAT_OPTIONS.map(([v, label, text]) => (
          <label
            key={v}
            className={cn(
              'flex cursor-pointer items-start gap-3 rounded-[10px] border p-3',
              value === v ? 'border-electric bg-electric-50/60' : 'border-line hover:border-electric/40',
            )}
          >
            <input type="radio" name="vatRegime" className="mt-0.5 accent-[#0876f3]" checked={value === v} onChange={() => onChange(v)} />
            <span>
              <span className="block text-sm font-semibold text-navy">{label}</span>
              <span className="mt-0.5 block text-[12px] text-muted">{text}</span>
            </span>
          </label>
        ))}
      </div>
      {error && <p className="mt-1 text-[12px] font-medium text-bad">{error}</p>}
    </div>
  )
}

export function DriverDataFields({
  value,
  onChange,
  errors = {},
  showNif,
}: {
  value: DriverProfile
  onChange: (v: DriverProfile) => void
  errors?: Record<string, string>
  showNif?: boolean
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Nome completo" error={errors.name} className="sm:col-span-2" required>
        <Input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} autoComplete="name" />
      </Field>
      <Field label="E-mail" error={errors.email} required>
        <Input type="email" value={value.email} onChange={(e) => onChange({ ...value, email: e.target.value })} autoComplete="email" />
      </Field>
      <PhoneField label="Telefone" value={value.phone} onChange={(phone) => onChange({ ...value, phone })} error={errors.phone} required />
      {showNif && (
        <>
          <NifField label="NIF" value={value.nif} onChange={(nif) => onChange({ ...value, nif })} error={errors.nif} required />
          <VatRegimeField value={value.vatRegime} onChange={(vatRegime) => onChange({ ...value, vatRegime })} error={errors.vatRegime} />
        </>
      )}
    </div>
  )
}
