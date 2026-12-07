import type { CatalogExtra, Category, UberCategory } from '@/shared/api/types'
import { UBER_LIST } from './uberVehicles'

/**
 * A lista de modelos aceites: cada modelo diz que categorias faz (sim ou não), como na lista da Uber, com Comfort e
 * Black separados. Nas campanhas há só quatro categorias: Comfort e Black contam os dois como Premium (reunião de
 * 24/11). A idade do carro é uma regra à parte, igual para todas: até 8 anos.
 */

/** Na cópia da lista da Uber: S Standard (UberX), G Green (elétricos), X Plus (UberXL), P Comfort ou Black. */
const CODE: Record<string, UberCategory> = { S: 'STANDARD', G: 'GREEN', X: 'PLUS', P: 'COMFORT' }

/** Idade máxima do carro, em anos, em todas as categorias. */
export const MAX_AGE = 8

/** As colunas da lista da Uber, pela ordem do CSV. */
export const UBER_CATS: { key: UberCategory; label: string; hint: string }[] = [
  { key: 'STANDARD', label: 'Standard', hint: 'UberX: restantes carros' },
  { key: 'GREEN', label: 'Green', hint: '100% elétricos' },
  { key: 'PLUS', label: 'Plus', hint: 'UberXL: monovolumes e carros grandes' },
  { key: 'COMFORT', label: 'Comfort', hint: 'Uber Comfort: conta como Premium nas campanhas' },
  { key: 'BLACK', label: 'Black', hint: 'Uber Black: conta como Premium nas campanhas' },
]

/** A categoria da campanha que cada categoria da Uber dá. */
export const CAMPAIGN_CAT: Record<UberCategory, Category> = { STANDARD: 'STANDARD', GREEN: 'GREEN', PLUS: 'PLUS', COMFORT: 'PREMIUM', BLACK: 'PREMIUM' }

/** Data da cópia da lista da Uber que vem no código. A Via Media atualiza-a uma vez por mês. */
export const UBER_LIST_DATE = '2026-11-01'

/** Modelos incluídos ou corrigidos pela administração. */
let extra: CatalogExtra[] = []
export function setCatalogExtra(list: CatalogExtra[]) {
  extra = list
}

const ORDER = UBER_CATS.map((c) => c.key)
const sorted = (list: UberCategory[]) => ORDER.filter((c) => list.includes(c))

/** Guardados antes: o ano mínimo por categoria (conta só que faz) e PREMIUM no lugar de COMFORT. */
const catsOfExtra = (x: CatalogExtra & { fromYear?: Record<string, number> }): UberCategory[] =>
  sorted(((x.categories ?? Object.keys(x.fromYear ?? {})) as string[]).map((c) => (c === 'PREMIUM' ? 'COMFORT' : c) as UberCategory))

const extraOf = (brand: string, model: string) => extra.find((x) => x.brand === brand && x.model === model)

export const vehicleBrands = () => [...new Set([...Object.keys(UBER_LIST), ...extra.map((x) => x.brand)])].sort((a, b) => a.localeCompare(b, 'pt'))

export const modelsOf = (brand: string) =>
  [...new Set([...Object.keys(UBER_LIST[brand] ?? {}), ...extra.filter((x) => x.brand === brand).map((x) => x.model)])].sort((a, b) => a.localeCompare(b, 'pt'))

/** As categorias da Uber que o modelo faz, conforme a lista ou a correção da Via Media (sem olhar à idade). */
export function modelCategories(brand: string, model: string): UberCategory[] {
  const added = extraOf(brand, model)
  if (added) return catsOfExtra(added)
  const text = UBER_LIST[brand]?.[model]
  if (!text) return []
  return sorted([
    ...new Set(
      text
        .split(' ')
        .map((part) => CODE[part[0]])
        .filter(Boolean),
    ),
  ])
}

/** Idade do carro neste ano (um carro do ano conta 0). */
export const carAge = (year: number, now = new Date()) => now.getFullYear() - year

/**
 * As categorias de campanha que o carro faz: as do modelo (Comfort e Black dão Premium) e, com o ano indicado,
 * nenhuma se o carro passou da idade máxima (8 anos).
 */
export function categoriesFor(brand: string, model: string, year?: number | null): Category[] {
  if (year && carAge(year) > MAX_AGE) return []
  const cats = new Set(modelCategories(brand, model).map((c) => CAMPAIGN_CAT[c]))
  return (['STANDARD', 'GREEN', 'PLUS', 'PREMIUM'] as Category[]).filter((c) => cats.has(c))
}

/** O ano mais antigo aceite, este ano. */
export const oldestYear = (now = new Date()) => now.getFullYear() - MAX_AGE

/** Está na cópia da lista da Uber (e não só nos incluídos pela Via Media). */
export const inUberList = (brand: string, model: string) => !!UBER_LIST[brand]?.[model]

/** Todos os modelos aceites, da lista da Uber e os incluídos pela Via Media, por marca e modelo. */
export function allModels(): CatalogExtra[] {
  return vehicleBrands().flatMap((brand) => modelsOf(brand).map((model) => ({ brand, model, categories: modelCategories(brand, model) })))
}

export const CSV_CATS: [UberCategory, string][] = UBER_CATS.map((c) => [c.key, c.label])

const cell = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
const toCsv = (rows: string[][]) => '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n')
const HEAD = ['Marca', 'Modelo', ...CSV_CATS.map(([, l]) => l)]

/** A lista em CSV (separado por ponto e vírgula): marca, modelo e "sim" em cada categoria que o modelo faz. */
export function catalogToCsv(list: CatalogExtra[]): string {
  return toCsv([HEAD, ...list.map((x) => [x.brand, x.model, ...CSV_CATS.map(([c]) => (x.categories.includes(c) ? 'sim' : ''))])])
}

/** O modelo do CSV para importar: o cabeçalho e duas linhas de exemplo. */
export function catalogCsvTemplate(): string {
  return toCsv([HEAD, ['Toyota', 'Corolla Touring Sports', 'sim', '', '', 'sim', ''], ['Tesla', 'Model Y', 'sim', 'sim', '', 'sim', 'sim']])
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
const YES = ['sim', 's', 'x', '1', 'yes', 'y', 'true', 'ok']
const NO = ['', 'nao', 'n', '0', 'no', 'false', '-']

/** Lê o CSV da lista: aceita ";" ou ",", com ou sem aspas, e as colunas pelo nome do cabeçalho. */
export function parseCatalogCsv(text: string): { rows: CatalogExtra[]; errors: string[] } {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim())
  if (!lines.length) return { rows: [], errors: ['O ficheiro está vazio.'] }
  const sep = (lines[0].match(/;/g)?.length ?? 0) >= (lines[0].match(/,/g)?.length ?? 0) ? ';' : ','
  const split = (line: string) => {
    const out: string[] = []
    let cur = ''
    let quoted = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"'
          i++
        } else if (ch === '"') quoted = false
        else cur += ch
      } else if (ch === '"') quoted = true
      else if (ch === sep) {
        out.push(cur.trim())
        cur = ''
      } else cur += ch
    }
    out.push(cur.trim())
    return out
  }
  const head = split(lines[0]).map(fold)
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h))
  const iBrand = col('marca', 'brand', 'make')
  const iModel = col('modelo', 'model')
  const names: Record<UberCategory, string[]> = {
    STANDARD: ['standard', 'uberx'],
    GREEN: ['green', 'electric'],
    PLUS: ['plus', 'uberxl', 'xl'],
    COMFORT: ['comfort', 'premium'],
    BLACK: ['black', 'uberblack'],
  }
  const iCats = CSV_CATS.map(([c]) => [c, col(...names[c])] as const)
  if (iBrand < 0 || iModel < 0) return { rows: [], errors: ['O cabeçalho tem de ter as colunas Marca e Modelo (e Standard, Green, Plus, Comfort e Black).'] }
  const rows: CatalogExtra[] = []
  const errors: string[] = []
  const seen = new Set<string>()
  lines.slice(1).forEach((line, n) => {
    const cells = split(line)
    const brand = cells[iBrand] ?? ''
    const model = cells[iModel] ?? ''
    if (!brand || !model) return errors.push(`Linha ${n + 2}: falta a marca ou o modelo.`)
    const categories: UberCategory[] = []
    let bad = ''
    for (const [c, i] of iCats) {
      const v = fold(i >= 0 ? (cells[i] ?? '') : '')
      // Um ano (ficheiros antigos) também conta como "faz esta categoria".
      if (YES.includes(v) || /^\d{4}$/.test(v)) categories.push(c)
      else if (!NO.includes(v)) bad ||= `valor "${cells[i]}" em ${CSV_CATS.find(([k]) => k === c)![1]} (use "sim" ou deixe vazio)`
    }
    // A linha só entra inteira: com um valor errado ou sem nenhuma categoria, fica de fora.
    if (bad) return errors.push(`Linha ${n + 2}: ${bad}.`)
    if (!categories.length) return errors.push(`Linha ${n + 2}: ${brand} ${model} sem nenhuma categoria marcada.`)
    const key = `${brand}|${model}`.toLowerCase()
    if (seen.has(key)) return errors.push(`Linha ${n + 2}: ${brand} ${model} aparece mais de uma vez.`)
    seen.add(key)
    rows.push({ brand, model, categories })
  })
  return { rows, errors }
}

export interface CatalogDiff {
  added: CatalogExtra[]
  changed: { row: CatalogExtra; before: UberCategory[] }[]
  /** Estão na lista atual mas não no ficheiro: a Uber pode tê-los tirado. */
  missing: CatalogExtra[]
  same: number
}

const sameCats = (a: UberCategory[], b: UberCategory[]) => a.length === b.length && a.every((c) => b.includes(c))

/** Compara o ficheiro com a lista atual: o que é novo, o que mudou de categorias e o que deixou de vir. */
export function compareCatalog(rows: CatalogExtra[], current: CatalogExtra[] = allModels()): CatalogDiff {
  const key = (x: { brand: string; model: string }) => `${x.brand}|${x.model}`.toLowerCase()
  const now = new Map(current.map((x) => [key(x), x]))
  const inFile = new Set(rows.map(key))
  const diff: CatalogDiff = { added: [], changed: [], missing: [], same: 0 }
  for (const r of rows) {
    const cur = now.get(key(r))
    if (!cur) diff.added.push(r)
    else if (!sameCats(cur.categories, r.categories)) diff.changed.push({ row: { ...r, brand: cur.brand, model: cur.model }, before: cur.categories })
    else diff.same++
  }
  diff.missing = current.filter((x) => !inFile.has(key(x)))
  return diff
}
