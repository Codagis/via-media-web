import type { PhotoAngle } from '@/shared/api/types'

/** Imagens ilustrativas para os dados de demonstração (as fotos reais vêm da câmara do dispositivo). */
export function carPhoto(opts: {
  angle: PhotoAngle
  plate: string
  wrapColor?: string | null
  brandText?: string | null
  damage?: boolean
  seed?: number
}): string {
  const { angle, plate, wrapColor, brandText, damage } = opts
  const seed = opts.seed ?? plate.charCodeAt(0) + plate.charCodeAt(plate.length - 1)
  const body = ['#d9dde4', '#2f3950', '#f2f2f2', '#8a94a6', '#1d2533'][seed % 5]
  const sky = ['#cfe3f5', '#e3edf7', '#dbe7f3'][seed % 3]
  const side = angle === 'LATERAL_ESQ' || angle === 'LATERAL_DIR' || angle === 'DETALHE'
  const flip = angle === 'LATERAL_DIR' ? 'scale(-1,1) translate(-320,0)' : ''
  const wrap = wrapColor
    ? side
      ? `<path d="M92 118 h120 v34 h-120z" fill="${wrapColor}" opacity=".95"/><text x="152" y="141" font-family="Inter,Arial" font-weight="700" font-size="15" fill="#fff" text-anchor="middle">${brandText ?? ''}</text>`
      : `<rect x="112" y="112" width="96" height="22" rx="4" fill="${wrapColor}"/><text x="160" y="128" font-family="Inter,Arial" font-weight="700" font-size="11" fill="#fff" text-anchor="middle">${brandText ?? ''}</text>`
    : ''
  const dmg = damage
    ? `<path d="M170 122 l18 6 l-10 4 l14 8" stroke="#b42318" stroke-width="2.5" fill="none"/><circle cx="182" cy="130" r="16" fill="none" stroke="#b42318" stroke-width="2" stroke-dasharray="4 3"/>`
    : ''
  const car = side
    ? `<g transform="${flip}"><path d="M40 150 q4-26 30-30 l40-26 q14-8 34-8 h52 q22 0 36 12 l26 22 q36 4 44 18 q4 8 2 22 h-264z" fill="${body}"/>
       <path d="M118 98 h40 v24 h-62z M166 98 h30 q12 0 20 8 l14 16 h-64z" fill="#9fb4c8" opacity=".85"/>${wrap}${dmg}
       <circle cx="92" cy="166" r="20" fill="#1b1f27"/><circle cx="92" cy="166" r="9" fill="#9aa3b2"/>
       <circle cx="236" cy="166" r="20" fill="#1b1f27"/><circle cx="236" cy="166" r="9" fill="#9aa3b2"/></g>`
    : `<path d="M70 168 v-46 q0-14 12-20 l22-30 q6-8 18-8 h76 q12 0 18 8 l22 30 q12 6 12 20 v46z" fill="${body}"/>
       <path d="M112 76 h96 l18 28 h-132z" fill="#9fb4c8" opacity=".85"/>${wrap}${dmg}
       <rect x="78" y="126" width="30" height="12" rx="4" fill="${angle === 'TRASEIRA' ? '#d0342c' : '#fff6d5'}"/>
       <rect x="212" y="126" width="30" height="12" rx="4" fill="${angle === 'TRASEIRA' ? '#d0342c' : '#fff6d5'}"/>
       <rect x="132" y="146" width="56" height="14" rx="2" fill="#fff" stroke="#1b1f27"/><text x="160" y="157" font-family="Arial" font-size="9" text-anchor="middle" fill="#1b1f27">${plate}</text>
       <rect x="74" y="168" width="34" height="14" rx="3" fill="#1b1f27"/><rect x="212" y="168" width="34" height="14" rx="3" fill="#1b1f27"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 220"><rect width="320" height="220" fill="${sky}"/><rect y="176" width="320" height="44" fill="#9aa1a8"/><path d="M0 196 h320" stroke="#e9eef3" stroke-width="3" stroke-dasharray="18 14"/>${car}</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
