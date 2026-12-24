import {
  forwardRef,
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { ChevronLeft, CircleAlert, Inbox, LoaderCircle, X } from 'lucide-react'
import { API_MODE, ApiError } from '@/shared/api/client'
import { uploadFile } from '@/shared/api/files'
import { errorMessage } from '@/shared/api/errors'
import type { Tone } from '@/shared/lib/format'
import { capitalizeFirst } from '@/shared/lib/fields'
import { rememberUpload, rememberUploadedFile } from '@/shared/lib/fileStore'

export const cn = (...c: (string | number | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// --- botões ----------------------------------------------------------------------------------------

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerSoft' | 'alert' | 'navy' | 'success'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-electric text-white hover:bg-royal shadow-sm',
  secondary: 'bg-white text-navy border border-line hover:border-electric/40 hover:bg-electric-50',
  ghost: 'text-graphite hover:bg-navy/5',
  danger: 'bg-white text-bad border border-bad/30 hover:bg-bad-50',
  /** Vermelho claro: destaca sem alarmar (por exemplo, "O carro não compareceu"). */
  dangerSoft: 'bg-bad-50 text-bad border border-bad/25 hover:bg-bad/10',
  /** Vermelho cheio: um botão que tem de saltar à vista (por exemplo, "Tive um problema"). */
  alert: 'bg-bad text-white shadow-sm hover:brightness-110',
  navy: 'bg-navy text-white hover:bg-navy-700',
  success: 'bg-ok text-white hover:brightness-110',
}
const SIZE = { sm: 'h-8 px-3 text-[13px] gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-5 text-[15px] gap-2' }

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: keyof typeof SIZE
  loading?: boolean
  icon?: ReactNode
  block?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, block, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center rounded-[10px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap',
        VARIANT[variant],
        SIZE[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  )
})

// --- superfícies -----------------------------------------------------------------------------------

export function Card({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('min-w-0 rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-card)]', className)} {...rest}>
      {children}
    </div>
  )
}

export function CardHeader({ title, subtitle, actions, icon }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
      <div className="flex min-w-0 items-start gap-3">
        {icon && <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-electric-50 text-electric">{icon}</div>}
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-navy">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}

export const CardBody = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cn('p-5', className)}>{children}</div>

const TONE: Record<Tone, string> = {
  neutral: 'bg-navy/[0.06] text-graphite',
  blue: 'bg-electric-50 text-royal',
  teal: 'bg-turquoise-50 text-[#036c8c]',
  green: 'bg-ok-50 text-ok',
  amber: 'bg-warn-50 text-warn',
  red: 'bg-bad-50 text-bad',
  navy: 'bg-navy text-white',
}

export function Badge({ tone = 'neutral', children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold', TONE[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

export function StatusBadge<K extends string>({ map, value }: { map: Record<K, [string, Tone]>; value: K }) {
  const [label, tone] = map[value] ?? [value, 'neutral']
  return (
    <Badge tone={tone} dot>
      {label}
    </Badge>
  )
}

// --- formulários -----------------------------------------------------------------------------------

export function Field({
  label,
  error,
  hint,
  children,
  className,
  required,
}: {
  label: ReactNode
  error?: string
  hint?: ReactNode
  children: ReactNode
  className?: string
  required?: boolean
}) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-[13px] font-semibold text-graphite">
        {label}
        {required && <span className="text-bad"> *</span>}
      </span>
      {children}
      {error ? (
        <span className="mt-1 block text-[12px] font-medium text-bad">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-[12px] text-muted">{hint}</span>
      ) : null}
    </label>
  )
}

const inputCls =
  'w-full rounded-[10px] border border-line bg-white px-3 text-sm text-navy placeholder:text-muted/70 transition-colors focus:border-electric focus:outline-none focus:ring-3 focus:ring-electric/15 disabled:bg-surface aria-[invalid=true]:border-bad'

/** Uma largura própria (w-20, w-24…) substitui o w-full da base: o `cn` só junta as classes, não resolve conflitos. */
const fieldCls = (className?: string) => (className && /(^|\s)w-/.test(className) ? inputCls.replace('w-full ', '') : inputCls)

/** Muda o valor como se a pessoa o tivesse escrito: o onChange do React e do react-hook-form disparam. */
export function setInputValue(el: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/** Campo de texto: ao sair, a primeira letra fica maiúscula, como nos formulários da Austera (keepCase desliga). */
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { keepCase?: boolean }>(function Input(
  { className, keepCase, onBlur, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cn(fieldCls(className), 'h-10', className)}
      onBlur={(e) => {
        const el = e.currentTarget
        if (!keepCase && el.type === 'text' && !el.readOnly && !el.inputMode) {
          const next = capitalizeFirst(el.value)
          if (next !== el.value) setInputValue(el, next)
        }
        onBlur?.(e)
      }}
      {...rest}
    />
  )
})

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={cn(fieldCls(className), 'h-10 pr-8', className)} {...rest}>
      {children}
    </select>
  )
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(fieldCls(className), 'min-h-[88px] py-2', className)} {...rest} />
})

/** Anexo de documento: guarda o nome do ficheiro (e, na demonstração, o próprio ficheiro no navegador). Na API real, vai por URL pré-assinada. */
export function FileField({
  label,
  value,
  onChange,
  error,
  hint,
  required,
  className,
}: {
  label: ReactNode
  value: string
  onChange: (name: string) => void
  error?: string
  hint?: ReactNode
  required?: boolean
  className?: string
}) {
  const [sending, setSending] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  // API real: o ficheiro sobe logo para o storage (link assinado) e só fica anexado depois de enviado.
  const send = async (input: HTMLInputElement, file: File) => {
    setUploadError(null)
    setSending(true)
    try {
      const uploaded = await uploadFile(file)
      rememberUploadedFile(file.name, uploaded.id)
      onChange(file.name)
    } catch (e) {
      setUploadError(errorMessage(e).detail)
      input.value = ''
      onChange('')
    } finally {
      setSending(false)
    }
  }
  return (
    <Field
      label={label}
      error={error ?? uploadError ?? undefined}
      hint={sending ? 'A enviar o ficheiro…' : value ? `Anexado: ${value}` : hint}
      required={required}
      className={className}
    >
      {/* Como na Austera: no telemóvel, o seletor do sistema oferece a câmara ou um ficheiro. */}
      <Input
        type="file"
        accept="image/*,.pdf,.heic,.heif,image/heic,image/heif"
        disabled={sending}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (API_MODE === 'http' && file) return void send(e.currentTarget, file)
          // Na demonstração, o ficheiro fica guardado no navegador para quem o confere o ver.
          if (file) rememberUpload(file)
          onChange(file?.name ?? '')
        }}
      />
    </Field>
  )
}

export function Checkbox({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: ReactNode
  description?: ReactNode
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-[10px] border p-3 transition-colors',
        checked ? 'border-electric bg-electric-50/60' : 'border-line bg-white hover:border-electric/40',
      )}
    >
      <input type="checkbox" className="mt-0.5 size-4 accent-[#0876f3]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-semibold text-navy">{label}</span>
        {description && <span className="mt-0.5 block text-[12px] text-muted">{description}</span>}
      </span>
    </label>
  )
}

// --- estrutura de página -----------------------------------------------------------------------------

export function PageHeader({ title, subtitle, actions, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: string }) {
  return (
    <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {back && (
          <Link to={back} className="mb-2 inline-flex items-center gap-1 text-[13px] font-semibold text-electric hover:text-royal">
            <ChevronLeft className="size-4" /> Voltar
          </Link>
        )}
        <h1 className="text-[26px] leading-tight font-bold tracking-[-0.01em] text-navy">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Stat({ label, value, sub, icon, tone = 'blue' }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: Tone }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12px] font-semibold tracking-wide text-muted uppercase">{label}</span>
        {icon && <span className={cn('grid size-8 place-items-center rounded-lg', TONE[tone])}>{icon}</span>}
      </div>
      <div className="tabular mt-2 text-[26px] leading-none font-bold text-navy">{value}</div>
      {sub && <div className="mt-1.5 text-[12px] text-muted">{sub}</div>}
    </Card>
  )
}

export function Progress({ value, max, className }: { value: number; max: number; className?: string }) {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-navy/[0.07]', className)} role="progressbar" aria-valuenow={value} aria-valuemax={max}>
      <div className="h-full rounded-full bg-electric transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  )
}

export function KeyValues({ items, cols = 2 }: { items: [ReactNode, ReactNode][]; cols?: 1 | 2 | 3 }) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-3', cols === 2 && 'sm:grid-cols-2', cols === 3 && 'sm:grid-cols-3')}>
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-[12px] font-semibold text-muted">{k}</dt>
          <dd className="mt-0.5 text-sm break-words text-navy">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Empty({ title, children, icon, action }: { title: string; children?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-3 grid size-11 place-items-center rounded-xl bg-electric-50 text-electric">{icon ?? <Inbox className="size-5" />}</div>
      <p className="text-sm font-semibold text-navy">{title}</p>
      {children && <p className="mt-1 max-w-sm text-[13px] text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cn('size-5 animate-spin text-electric', className)} />
}

export function Loading({ label = 'A carregar…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted">
      <Spinner /> {label}
    </div>
  )
}

export function ErrorBox({ error }: { error: unknown }) {
  const msg = error instanceof ApiError ? errorMessage(error).detail : 'Ocorreu um erro inesperado.'
  return (
    <div className="flex items-start gap-2 rounded-[10px] border border-bad/20 bg-bad-50 px-4 py-3 text-sm text-bad">
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      <span>{msg}</span>
    </div>
  )
}

export function Notice({
  tone = 'blue',
  icon,
  title,
  children,
  className,
}: {
  tone?: Tone
  icon?: ReactNode
  title?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-start gap-3 rounded-[12px] px-4 py-3 text-[13px]', TONE[tone], className)}>
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn(!!title && 'mt-0.5', 'opacity-90')}>{children}</div>}
      </div>
    </div>
  )
}

// --- tabelas --------------------------------------------------------------------------------------

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full min-w-[640px] border-collapse text-sm">{children}</table>
    </div>
  )
}
export const Th = ({ children, className }: { children?: ReactNode; className?: string }) => (
  <th className={cn('border-b border-line bg-surface/70 px-4 py-2.5 text-left text-[12px] font-semibold tracking-wide text-muted uppercase', className)}>
    {children}
  </th>
)
export const Td = ({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) => (
  <td colSpan={colSpan} className={cn('border-b border-line/70 px-4 py-3 align-middle text-navy', className)}>
    {children}
  </td>
)

// --- separadores ----------------------------------------------------------------------------------

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            '-mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors',
            value === t.id ? 'border-electric text-electric' : 'border-transparent text-muted hover:text-navy',
          )}
        >
          {t.label}
          {t.count !== undefined && <span className={cn('rounded-full px-1.5 text-[11px]', value === t.id ? 'bg-electric-50' : 'bg-navy/5')}>{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

// --- modal ----------------------------------------------------------------------------------------

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean | 'xl'
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-navy/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl',
          wide === 'xl' ? 'sm:max-w-6xl' : wide ? 'sm:max-w-3xl' : 'sm:max-w-lg',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[17px] font-bold text-navy">{title}</h2>
            {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="-mr-1 rounded-lg p-1 text-muted hover:bg-navy/5 hover:text-navy" aria-label="Fechar">
            <X className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

// --- linha do tempo -------------------------------------------------------------------------------

export function Steps({ steps }: { steps: { label: string; detail?: ReactNode; state: 'done' | 'current' | 'todo' | 'failed' }[] }) {
  return (
    <ol className="relative space-y-4">
      {steps.map((s, i) => (
        <li key={i} className="relative flex gap-3">
          {i < steps.length - 1 && (
            <span className={cn('absolute top-6 left-[11px] h-[calc(100%-4px)] w-0.5', s.state === 'done' ? 'bg-electric' : 'bg-line')} />
          )}
          <span
            className={cn(
              'relative z-10 grid size-6 shrink-0 place-items-center rounded-full border-2 text-[11px] font-bold',
              s.state === 'done' && 'border-electric bg-electric text-white',
              s.state === 'current' && 'border-electric bg-white text-electric',
              s.state === 'todo' && 'border-line bg-white text-muted',
              s.state === 'failed' && 'border-bad bg-bad text-white',
            )}
          >
            {s.state === 'done' ? '✓' : s.state === 'failed' ? '!' : i + 1}
          </span>
          <div className="min-w-0 pb-1">
            <p className={cn('text-sm font-semibold', s.state === 'todo' ? 'text-muted' : 'text-navy')}>{s.label}</p>
            {s.detail && <div className="mt-0.5 text-[12px] text-muted">{s.detail}</div>}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** Logótipo da marca anunciante; sem imagem, ou se ela não abrir, mostra as iniciais. */
export function BrandLogo({ src, name, color = '#0876F3', className }: { src?: string | null; name: string; color?: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  if (src && src !== failed)
    return (
      <img
        src={src}
        alt={`Logo ${name}`}
        onError={() => setFailed(src)}
        className={cn('size-11 shrink-0 rounded-xl border border-line bg-white object-contain', className)}
      />
    )
  const initials = name
    .split(/[ ,]/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
  return (
    <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl text-[13px] font-bold text-white', className)} style={{ background: color }}>
      {initials}
    </span>
  )
}

export function Logo({
  variant = 'horizontal',
  className,
}: {
  variant?: 'horizontal' | 'inverse' | 'symbol' | 'vertical' | 'vertical-inverse'
  className?: string
}) {
  const [file, width, height] = LOGOS[variant]
  return (
    <picture>
      <source srcSet={`/img/${file}.avif`} type="image/avif" />
      <img
        src={`/img/${file}.webp`}
        alt="Via Media — Publicidade em movimento"
        width={width}
        height={height}
        className={cn('select-none', className)}
        draggable={false}
      />
    </picture>
  )
}

/** Ficheiro (em public/img, versões .avif e .webp) e dimensões reais de cada logo. Os .png ficam para OG e ícones. */
const LOGOS = {
  horizontal: ['logo-horizontal', 520, 83],
  inverse: ['logo-horizontal-inverse', 520, 89],
  symbol: ['symbol', 256, 123],
  vertical: ['logo-vertical', 520, 329],
  'vertical-inverse': ['logo-vertical-inverse', 520, 354],
} as const
