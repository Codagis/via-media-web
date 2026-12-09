import { useMemo, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { DISTRICTS, MUNICIPALITIES } from '@/shared/lib/portugal'
import {
  isPlate,
  isPostalCode,
  isValidIban,
  joinPhone,
  maskIban,
  maskPlate,
  maskPostalCode,
  nifProblem,
  onlyDigits,
  PHONE_CODES,
  phoneParts,
  phoneProblem,
} from '@/shared/lib/fields'
import { cn, Field, FileField, Input } from './kit'

// Campos com as regras dos formulários da Austera: formatam enquanto se escreve e explicam o erro ao sair.

interface FieldProps {
  label: ReactNode
  value: string
  onChange: (v: string) => void
  error?: string
  hint?: ReactNode
  required?: boolean
  className?: string
  disabled?: boolean
  placeholder?: string
}

/** Mostra o problema do valor só depois de a pessoa sair do campo. */
function useTouched() {
  const [touched, setTouched] = useState(false)
  return { touched, onBlur: () => setTouched(true) }
}

export function NifField({ label, value, onChange, error, hint, required, className, disabled, placeholder }: FieldProps) {
  const t = useTouched()
  const problem = t.touched ? nifProblem(value) : ''
  const shown = error || problem || undefined
  return (
    <Field label={label} error={shown} hint={hint} required={required} className={className}>
      <Input
        inputMode="numeric"
        maxLength={9}
        autoComplete="off"
        value={value}
        disabled={disabled}
        placeholder={placeholder ?? '9 algarismos'}
        onChange={(e) => onChange(onlyDigits(e.target.value, 9))}
        onBlur={t.onBlur}
        aria-invalid={!!shown}
      />
    </Field>
  )
}

export function IbanField({ label, value, onChange, error, hint, required, className, disabled }: FieldProps) {
  const t = useTouched()
  const problem = t.touched && value && !isValidIban(value) ? 'IBAN inválido: confira as letras e os algarismos (no máximo 25).' : ''
  const shown = error || problem || undefined
  return (
    <Field label={label} error={shown} hint={hint} required={required} className={className}>
      <Input
        keepCase
        spellCheck={false}
        autoComplete="off"
        value={maskIban(value)}
        disabled={disabled}
        placeholder="PT50 0000 0000 00000000000 00"
        onChange={(e) => onChange(maskIban(e.target.value))}
        onBlur={t.onBlur}
        aria-invalid={!!shown}
      />
    </Field>
  )
}

export function PostalCodeField({ label, value, onChange, error, hint, required, className, disabled }: FieldProps) {
  const t = useTouched()
  const problem = t.touched && value && !isPostalCode(value) ? 'Use o formato 1234-567.' : ''
  const shown = error || problem || undefined
  return (
    <Field label={label} error={shown} hint={hint} required={required} className={className}>
      <Input
        inputMode="numeric"
        maxLength={8}
        autoComplete="postal-code"
        value={value}
        disabled={disabled}
        placeholder="0000-000"
        onChange={(e) => onChange(maskPostalCode(e.target.value))}
        onBlur={t.onBlur}
        aria-invalid={!!shown}
      />
    </Field>
  )
}

export function PlateField({ label, value, onChange, error, hint, required, className, disabled }: FieldProps) {
  const t = useTouched()
  const problem = t.touched && value && !isPlate(value) ? 'Use o formato XX-XX-XX.' : ''
  const shown = error || problem || undefined
  return (
    <Field label={label} error={shown} hint={hint} required={required} className={className}>
      <Input
        keepCase
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={8}
        value={value}
        disabled={disabled}
        placeholder="AA-00-AA"
        onChange={(e) => onChange(maskPlate(e.target.value))}
        onBlur={t.onBlur}
        aria-invalid={!!shown}
      />
    </Field>
  )
}

/** Indicativo do país e número nacional, como na Austera. O valor fica "+351 912345678". */
export function PhoneField({ label, value, onChange, error, hint, required, className, disabled }: FieldProps) {
  const t = useTouched()
  const { code, national } = phoneParts(value)
  const problem = t.touched && national ? phoneProblem(value) : ''
  const shown = error || problem || undefined
  return (
    <Field label={label} error={shown} hint={hint} required={required} className={className}>
      <span className="flex gap-2">
        <span className="w-[7.75rem] shrink-0">
          <ComboBox
            ariaLabel="Indicativo"
            allowEmpty={false}
            matchHint
            listClassName="min-w-[14rem]"
            value={code}
            invalid={!!shown}
            disabled={disabled}
            onChange={(c) => onChange(joinPhone(c, national))}
            options={PHONE_CODES.map(([c, iso, country]) => ({ value: c, label: `${iso} +${c}`, hint: country }))}
          />
        </span>
        <span className="min-w-0 flex-1">
          <Input
            inputMode="numeric"
            maxLength={12}
            autoComplete="tel-national"
            value={national}
            disabled={disabled}
            placeholder="912345678"
            onChange={(e) => onChange(joinPhone(code, onlyDigits(e.target.value, 12)))}
            onBlur={t.onBlur}
            aria-invalid={!!shown}
          />
        </span>
      </span>
    </Field>
  )
}

/** Documento com duas faces: frente e verso, cada uma com ficheiro ou fotografia na hora. */
export function DocumentSides({
  label,
  front,
  back,
  onChange,
  error,
  hint,
  required,
  className,
}: {
  label: string
  front: string
  back: string
  onChange: (front: string, back: string) => void
  error?: string
  hint?: ReactNode
  required?: boolean
  className?: string
}) {
  return (
    <div className={cn('grid gap-3 sm:grid-cols-2', className)}>
      <FileField
        label={`${label} (frente)`}
        value={front}
        onChange={(f) => onChange(f, back)}
        error={error && !front ? error : undefined}
        hint={hint}
        required={required}
      />
      <FileField
        label={`${label} (verso)`}
        value={back}
        onChange={(b) => onChange(front, b)}
        error={error && !back ? error : undefined}
        hint="Carregue um ficheiro ou tire a fotografia no telemóvel."
        required={required}
      />
    </div>
  )
}

/** Escolha entre poucas opções, todas à vista: sem lista para abrir. */
export function Choice<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  size = 'md',
  className,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  ariaLabel?: string
  size?: 'sm' | 'md'
  className?: string
}) {
  return (
    <span role="radiogroup" aria-label={ariaLabel} className={cn('inline-flex max-w-full rounded-[10px] border border-line bg-white p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => o.value !== value && onChange(o.value)}
          className={cn(
            'rounded-[8px] px-3 font-semibold whitespace-nowrap transition-colors',
            size === 'sm' ? 'h-8 text-[12px]' : 'h-10 text-[13px]',
            o.value === value ? 'bg-electric text-white' : 'text-graphite hover:bg-electric-50',
          )}
        >
          {o.label}
        </button>
      ))}
    </span>
  )
}

export type ComboOption = string | { value: string; label?: string; hint?: string }

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Lista em que também se escreve: filtra sem olhar a acentos nem maiúsculas.
 * Só aceita opções da lista; o que não corresponder volta ao valor anterior.
 */
/**
 * Distrito e concelho de Portugal: o concelho só fica disponível depois do distrito e mostra apenas os
 * concelhos desse distrito. Mudar de distrito limpa o concelho.
 */
export function DistrictMunicipalityFields({
  district,
  municipality,
  onChange,
  errors = {},
  required,
  districtHint,
}: {
  district: string
  municipality: string
  onChange: (district: string, municipality: string) => void
  errors?: { district?: string; municipality?: string }
  required?: boolean
  districtHint?: string
}) {
  return (
    <>
      <Field label="Distrito" error={errors.district} hint={districtHint} required={required}>
        <ComboBox
          value={district}
          onChange={(d) => onChange(d, '')}
          options={DISTRICTS}
          invalid={!!errors.district}
          placeholder="Escreva ou escolha o distrito"
        />
      </Field>
      <Field label="Concelho" error={errors.municipality} required={required}>
        <ComboBox
          value={municipality}
          onChange={(m) => onChange(district, m)}
          options={MUNICIPALITIES[district] ?? []}
          disabled={!district}
          invalid={!!errors.municipality}
          placeholder={district ? 'Escreva ou escolha o concelho' : 'Escolha primeiro o distrito'}
        />
      </Field>
    </>
  )
}

export function ComboBox({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  className,
  ariaLabel,
  emptyText = 'Sem resultados',
  allowEmpty = true,
  matchHint,
  listClassName,
  selectOnly,
  invalid,
}: {
  value: string
  onChange: (v: string) => void
  options: ComboOption[]
  placeholder?: string
  disabled?: boolean
  className?: string
  ariaLabel?: string
  emptyText?: string
  allowEmpty?: boolean
  matchHint?: boolean
  listClassName?: string
  /** Só escolher da lista, sem escrever (filtros). */ selectOnly?: boolean
  /** Com erro: borda vermelha, como os outros campos. */
  invalid?: boolean
}) {
  const opts = useMemo(
    () => options.map((o) => (typeof o === 'string' ? { value: o, label: o, hint: undefined } : { ...o, label: o.label ?? o.value })),
    [options],
  )
  const [text, setText] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const current = opts.find((o) => o.value === value)
  const filtered = useMemo(() => {
    const q = fold((text ?? '').trim())
    if (!q) return opts
    // No indicativo, também se procura pelo nome do país.
    const hay = (o: (typeof opts)[number]) => fold(matchHint && o.hint ? `${o.label} ${o.hint}` : o.label)
    const hits = opts.filter((o) => hay(o).includes(q))
    const first = (o: (typeof opts)[number]) => fold(o.label).startsWith(q) || (!!matchHint && !!o.hint && fold(o.hint).startsWith(q))
    return [...hits.filter(first), ...hits.filter((o) => !first(o))]
  }, [opts, text, matchHint])
  const shown = filtered.slice(0, 80)
  const pick = (o: (typeof opts)[number]) => {
    if (o.value !== value) onChange(o.value)
    setText(null)
    setOpen(false)
  }
  const commit = () => {
    if (text !== null) {
      const q = fold(text.trim())
      const exact = opts.find((o) => fold(o.label) === q || (!!matchHint && !!o.hint && fold(o.hint) === q))
      // Sem texto, fica vazio (se o campo o permitir); com texto que não está na lista, volta ao valor anterior.
      if (!q) {
        if (allowEmpty && value) onChange('')
      } else if (exact && exact.value !== value) onChange(exact.value)
    }
    setText(null)
    setOpen(false)
  }
  return (
    <span className={cn('relative block', className)}>
      <Input
        keepCase
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        autoComplete="off"
        className={cn('pr-9', selectOnly && 'cursor-pointer caret-transparent select-none')}
        disabled={disabled}
        readOnly={selectOnly}
        placeholder={placeholder}
        value={text ?? current?.label ?? ''}
        onFocus={(e) => {
          if (!selectOnly) e.currentTarget.select()
          setOpen(true)
          setActive(Math.max(0, selectOnly ? opts.findIndex((o) => o.value === value) : 0))
        }}
        onMouseDown={(e) => {
          // Já focado: o clique abre ou fecha a lista (o primeiro clique abre-a pelo foco).
          if (selectOnly && document.activeElement === e.currentTarget) setOpen((o) => !o)
        }}
        onChange={(e) => {
          setText(e.target.value)
          setOpen(true)
          setActive(0)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setOpen(true)
            setActive((i) => Math.min(i + 1, shown.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((i) => Math.max(i - 1, 0))
          } else if (e.key === 'Enter') {
            if (open && shown[active]) {
              e.preventDefault()
              pick(shown[active])
            }
          } else if (e.key === 'Escape') {
            setText(null)
            setOpen(false)
          } else if (selectOnly && e.key === ' ') {
            e.preventDefault()
            setOpen(true)
          }
        }}
      />
      <ChevronDown className="pointer-events-none absolute top-3 right-3 size-4 text-muted" />
      {open && !disabled && (
        <ul
          role="listbox"
          className={cn('absolute z-40 mt-1 max-h-64 w-full overflow-auto rounded-[10px] border border-line bg-white py-1 shadow-lg', listClassName)}
        >
          {shown.map((o, i) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              className={cn(
                'flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm',
                i === active ? 'bg-electric-50 text-navy' : 'text-graphite',
                o.value === value && 'font-semibold',
              )}
              onMouseEnter={() => setActive(i)}
              // mousedown antes do blur: a escolha não se perde
              onMouseDown={(e) => {
                e.preventDefault()
                pick(o)
              }}
            >
              <span className="truncate">{o.label}</span>
              {o.hint && <span className="shrink-0 text-[12px] text-muted">{o.hint}</span>}
            </li>
          ))}
          {!shown.length && <li className="px-3 py-2 text-[13px] text-muted">{emptyText}</li>}
        </ul>
      )}
    </span>
  )
}
