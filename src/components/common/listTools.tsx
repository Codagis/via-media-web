import { DEFAULT_PAGE_SIZE } from '@/shared/api/client'
import { ComboBox } from '@/shared/ui/inputs'
import { Button, Card, cn, Empty, Input } from '@/shared/ui/kit'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Info, Search, SearchX, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'

export const plain = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function useSearch() {
  const [q, setQ] = useState('')
  const term = plain(q.trim())
  return {
    q,
    setQ,
    active: !!term,
    match: (...fields: (string | number | null | undefined)[]) => !term || fields.some((f) => f != null && plain(String(f)).includes(term)),
  }
}

export function useTabParam<T extends string>(tabs: readonly T[], fallback: T = tabs[0]) {
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab') as T | null
  const tab: T = raw && tabs.includes(raw) ? raw : fallback
  const setTab = (t: T) =>
    setParams(
      () => {
        // Parte do endereço atual (não do da última renderização): vários filtros mudados seguidos não se perdem.
        const next = new URLSearchParams(window.location.search)
        if (t === fallback) next.delete('tab')
        else next.set('tab', t)
        return next
      },
      { replace: true },
    )
  return [tab, setTab] as const
}

export function useParamState<T extends string>(key: string) {
  const [params, setParams] = useSearchParams()
  const value = (params.get(key) ?? '') as T | ''
  const set = (v: T | '') =>
    setParams(
      () => {
        // Parte do endereço atual (não do da última renderização): vários filtros mudados seguidos não se perdem.
        const next = new URLSearchParams(window.location.search)
        if (v) next.set(key, v)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  return [value, set] as const
}

export function ClearFilters({ show, onClear }: { show: boolean; onClear: () => void }) {
  if (!show) return null
  return (
    <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={onClear}>
      Limpar filtros
    </Button>
  )
}

export function HowItWorks({ children }: { children: ReactNode }) {
  return (
    <details className="group mb-4 rounded-[12px] border border-line bg-white px-4 py-2.5 text-[13px] text-graphite">
      <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold text-navy [&::-webkit-details-marker]:hidden">
        <Info className="size-4 text-electric" />
        Como funciona
        <ChevronDown className="ml-auto size-4 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-2 space-y-1.5">{children}</div>
    </details>
  )
}

/**
 * Página atual de uma lista. Volta à primeira quando `resetKey` muda (outro filtro, outra pesquisa),
 * para não ficar numa página que já não existe.
 */
export function usePage(resetKey = '') {
  const [state, setState] = useState({ key: resetKey, page: 0 })
  const page = state.key === resetKey ? state.page : 0
  return [page, (next: number) => setState({ key: resetKey, page: next })] as const
}

/** Corta uma lista já carregada na página pedida (a última, se a pedida já não existir). */
export function paginate<T>(items: T[], page: number, size = DEFAULT_PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(items.length / size))
  const current = Math.min(Math.max(0, page), pages - 1)
  return { items: items.slice(current * size, current * size + size), page: current, size, total: items.length }
}

/**
 * Navegação entre páginas por baixo de uma tabela. Serve para listas cortadas com `paginate` e para as páginas
 * da API (`page`, `size`, `totalElements`). Não aparece quando tudo cabe numa página.
 */
export function Pagination({ page, size, total, onChange }: { page: number; size: number; total: number; onChange: (page: number) => void }) {
  const pages = Math.ceil(total / size)
  if (pages <= 1) return null
  const from = page * size + 1
  const to = Math.min(total, (page + 1) * size)
  return (
    <nav aria-label="Paginação" className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-[13px] text-muted">
      <span>
        {from}–{to} de {total}
      </span>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="ghost" icon={<ChevronLeft className="size-4" />} disabled={page === 0} onClick={() => onChange(page - 1)}>
          Anterior
        </Button>
        <span className="px-1">
          Página {page + 1} de {pages}
        </span>
        <Button size="sm" variant="ghost" disabled={page >= pages - 1} onClick={() => onChange(page + 1)}>
          Seguinte <ChevronRight className="size-4" />
        </Button>
      </div>
    </nav>
  )
}

export function ListToolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mb-4 flex flex-wrap items-center gap-2', className)}>{children}</div>
}

export function SearchBox({ value, onChange, placeholder = 'Pesquisar' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
      {/* O texto da caixa fica curto (o longo era cortado); o que se pode pesquisar aparece ao passar o rato. */}
      <Input
        className="pl-9"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Pesquisar"
        title={placeholder === 'Pesquisar' ? undefined : `Pesquisar por: ${placeholder.charAt(0).toLowerCase() + placeholder.slice(1)}`}
        aria-label={placeholder}
      />
    </div>
  )
}

export const TYPE_FROM = 7

export function FilterSelect<T extends string>({
  value,
  onChange,
  options,
  all,
  label,
  searchable,
}: {
  value: T | ''
  onChange: (v: T | '') => void
  options: { value: T; label: string; count?: number }[]
  /** O texto de "todos", por exemplo "Todos os estados". */
  all: string
  /** Para leitores de ecrã: o que o filtro escolhe. */
  label: string
  /** Deixa escrever mesmo com poucas opções (listas que vão crescer: contas, campanhas, motoristas). */
  searchable?: boolean
}) {
  const typing = searchable || options.length >= TYPE_FROM
  return (
    <ComboBox
      selectOnly={!typing}
      placeholder={typing ? `${all} (escreva para procurar)` : undefined}
      emptyText="Nada com esse nome"
      className="w-full sm:w-56"
      ariaLabel={label}
      value={value}
      onChange={(v) => onChange(v as T | '')}
      options={[
        { value: '', label: all },
        ...options.map((o) => ({ value: o.value, label: o.label, hint: o.count === undefined ? undefined : String(o.count) })),
      ]}
    />
  )
}

export function NoResults({ onClear, card = true }: { onClear: () => void; card?: boolean }) {
  const body = (
    <Empty
      title="Nenhum resultado"
      icon={<SearchX className="size-5" />}
      action={
        <Button size="sm" variant="secondary" onClick={onClear}>
          Limpar filtros
        </Button>
      }
    >
      Nada corresponde à pesquisa ou aos filtros escolhidos.
    </Empty>
  )
  return card ? <Card>{body}</Card> : body
}

export const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

export const THIS_YEAR = String(new Date().getFullYear())

export const YEARS = Array.from({ length: 5 }, (_, i) => String(Number(THIS_YEAR) - i))

export const MIN_DAY = `${YEARS[4]}-01-01`

export const MAX_DAY = `${THIS_YEAR}-12-31`

export const ddmm = (iso: string) => iso.split('-').reverse().join('/')

export function useDateFilter() {
  const [year, setYear] = useParamState('ano')
  const [month, setMonth] = useParamState('mes')
  const [from, setFrom] = useParamState('de')
  const [to, setTo] = useParamState('ate')
  // Endereços antigos (?mes=2026-11) continuam a funcionar.
  const legacy = /^\d{4}-\d{2}$/.test(month) ? month : ''
  // Só o mês, sem ano: vale o ano atual.
  const y = legacy ? legacy.slice(0, 4) : year || (month ? THIS_YEAR : '')
  const m = legacy ? legacy.slice(5, 7) : month
  const range = !!(from || to)
  const active = range || !!y
  const match = (iso: string | null | undefined) => {
    if (!active) return true
    if (!iso) return false
    const day = iso.slice(0, 10)
    if (range) return (!from || day >= from) && (!to || day <= to)
    return day.startsWith(m ? `${y}-${m}` : y)
  }
  const label = range
    ? from && to
      ? `${ddmm(from)} – ${ddmm(to)}`
      : from
        ? `Desde ${ddmm(from)}`
        : `Até ${ddmm(to)}`
    : y
      ? m
        ? `${MONTHS[Number(m) - 1]} de ${y}`
        : y
      : ''
  // Uma só mudança no endereço: várias seguidas perdiam-se (cada uma partia do endereço antigo).
  const [, setParams] = useSearchParams()
  const clear = () =>
    setParams(
      () => {
        // Parte do endereço atual (não do da última renderização): vários filtros mudados seguidos não se perdem.
        const next = new URLSearchParams(window.location.search)
        for (const k of ['ano', 'mes', 'de', 'ate']) next.delete(k)
        return next
      },
      { replace: true },
    )
  return { year: y, month: m, from, to, setYear, setMonth, setFrom, setTo, active, match, label, clear }
}

export type DateFilterState = ReturnType<typeof useDateFilter>

export function DateFilter({ f, dates, label = 'Data' }: { f: DateFilterState; dates: (string | null | undefined)[]; label?: string }) {
  const [open, setOpen] = useState(false)
  void dates
  const years = [...new Set([...YEARS, ...(f.year ? [f.year] : [])])].sort().reverse()
  const range = !!(f.from || f.to)
  return (
    <span className="relative w-full sm:w-auto">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex h-10 w-full items-center gap-2 rounded-[10px] border bg-white px-3 text-sm sm:w-56',
          f.active ? 'border-electric/50 font-semibold text-navy' : 'border-line text-graphite',
        )}
      >
        <CalendarDays className="size-4 shrink-0 text-muted" />
        <span className="truncate">{f.active ? f.label : `${label}: todas`}</span>
        <ChevronDown className="ml-auto size-4 shrink-0 text-muted" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute z-40 mt-1 w-[min(92vw,320px)] space-y-3 rounded-[12px] border border-line bg-white p-4 shadow-lg">
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[12px] font-semibold text-muted">
                Ano
                <select
                  className="mt-1 h-9 w-full rounded-[8px] border border-line bg-white px-2 text-sm text-navy disabled:opacity-50"
                  value={f.year}
                  disabled={range}
                  onChange={(e) => (f.setYear(e.target.value), !e.target.value && f.setMonth(''))}
                >
                  <option value="">Todos</option>
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[12px] font-semibold text-muted">
                Mês
                <select
                  className="mt-1 h-9 w-full rounded-[8px] border border-line bg-white px-2 text-sm text-navy disabled:opacity-50"
                  value={f.month}
                  disabled={range}
                  onChange={(e) => f.setMonth(e.target.value)}
                >
                  <option value="">Todos</option>
                  {MONTHS.map((n, i) => (
                    <option key={n} value={String(i + 1).padStart(2, '0')}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div>
              <p className="text-[12px] font-semibold text-muted">Ou um período</p>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <Input
                  type="date"
                  aria-label="De"
                  value={f.from}
                  min={MIN_DAY}
                  max={f.to || MAX_DAY}
                  onChange={(e) => f.setFrom(e.target.value)}
                  className="h-9"
                />
                <Input
                  type="date"
                  aria-label="Até"
                  value={f.to}
                  min={f.from || MIN_DAY}
                  max={MAX_DAY}
                  onChange={(e) => f.setTo(e.target.value)}
                  className="h-9"
                />
              </div>
              <p className="mt-1 text-[11px] text-muted">Com o período preenchido, o ano e o mês não contam. Pode deixar uma das datas em branco.</p>
            </div>
            <div className="flex justify-between">
              <Button size="sm" variant="ghost" onClick={f.clear} disabled={!f.active}>
                Limpar
              </Button>
              <Button size="sm" onClick={() => setOpen(false)}>
                Fechar
              </Button>
            </div>
          </div>
        </>
      )}
    </span>
  )
}
