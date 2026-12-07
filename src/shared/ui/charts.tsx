import { useState } from 'react'
import { num } from '@/shared/lib/format'
import { cn } from './kit'

/**
 * Barras verticais de uma só série (magnitude → um único tom, Electric Blue da marca).
 * Marcas finas com topo arredondado de 4px, 2px de espaço entre barras, grelha recessiva
 * e tooltip por barra com área de toque da coluna inteira.
 */
export function ColumnChart({
  data,
  unit,
  height = 180,
  formatX,
}: {
  data: { x: string; y: number }[]
  unit: string
  height?: number
  formatX?: (x: string) => string
}) {
  const [hover, setHover] = useState<number | null>(null)
  if (!data.length) return <p className="py-8 text-center text-[13px] text-muted">Sem dados ainda.</p>
  const max = Math.max(...data.map((d) => d.y)) || 1
  const nice = niceMax(max)
  const W = 640
  const padL = 40
  const padB = 22
  const plotW = W - padL - 6
  const plotH = height - padB - 8
  const slot = plotW / data.length
  const barW = Math.max(2, Math.min(22, slot - 2))
  const ticks = [0, nice / 2, nice]
  const labelEvery = Math.ceil(data.length / 8)
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${height}`} className="h-auto w-full" role="img" aria-label={`Gráfico de ${unit} por dia`}>
        {ticks.map((t) => {
          const y = 8 + plotH - (t / nice) * plotH
          return (
            <g key={t}>
              <line x1={padL} x2={W - 6} y1={y} y2={y} stroke="#E3E8F1" strokeWidth={1} />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize={10} fill="#64708A">
                {num(t)}
              </text>
            </g>
          )
        })}
        {data.map((d, i) => {
          const h = Math.max(1, (d.y / nice) * plotH)
          const x = padL + i * slot + (slot - barW) / 2
          const y = 8 + plotH - h
          const r = Math.min(4, barW / 2, h)
          return (
            <g key={d.x} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={padL + i * slot} y={8} width={slot} height={plotH} fill="transparent" />
              <path
                d={`M${x},${8 + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${8 + plotH} Z`}
                fill={hover === null || hover === i ? '#0876F3' : '#9cc6fa'}
              />
              {i % labelEvery === 0 && (
                <text x={padL + i * slot + slot / 2} y={height - 6} textAnchor="middle" fontSize={10} fill="#64708A">
                  {formatX ? formatX(d.x) : d.x}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg bg-navy px-2.5 py-1.5 text-[12px] whitespace-nowrap text-white shadow-lg"
          style={{ left: `${((padL + hover * slot + slot / 2) / W) * 100}%` }}
        >
          <span className="text-white/70">{formatX ? formatX(data[hover].x) : data[hover].x}</span> ·{' '}
          <span className="tabular font-semibold">
            {num(data[hover].y)} {unit}
          </span>
        </div>
      )}
    </div>
  )
}

/** Barras horizontais com rótulo direto (lista curta ordenada por valor). */
export function BarList({
  data,
  unit,
  max: maxItems = 8,
  className,
}: {
  data: { label: string; value: number }[]
  unit: string
  max?: number
  className?: string
}) {
  const items = data.slice(0, maxItems)
  const max = Math.max(1, ...items.map((d) => d.value))
  if (!items.length) return <p className="py-6 text-center text-[13px] text-muted">Sem dados ainda.</p>
  return (
    <ul className={cn('space-y-2.5', className)}>
      {items.map((d) => (
        <li key={d.label} className="group" title={`${d.label}: ${num(d.value)} ${unit}`}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
            <span className="truncate font-medium text-navy">{d.label}</span>
            <span className="tabular shrink-0 text-muted">
              {num(d.value)} {unit}
            </span>
          </div>
          <div className="h-2 rounded-full bg-navy/[0.05]">
            <div className="h-2 rounded-full bg-electric transition-[width] group-hover:bg-royal" style={{ width: `${Math.max(2, (d.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

function niceMax(v: number) {
  const p = 10 ** Math.floor(Math.log10(v))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p
  return 10 * p
}
