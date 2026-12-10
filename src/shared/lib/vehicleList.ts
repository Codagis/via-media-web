import type { CatalogBrand, CatalogModelEntry, Category } from '@/shared/api/types'

/** Idade máxima do carro, igual em todas as categorias (a mesma regra da API). */
export const MAX_CAR_AGE = 8

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** As marcas da lista de `GET /vehicle-catalog`, pela ordem da API. */
export const brandsIn = (list: CatalogBrand[] | undefined) => (list ?? []).map((b) => b.brand)

/** Os modelos da marca (maiúsculas e espaços nas pontas não contam, como na API). */
export const modelsIn = (list: CatalogBrand[] | undefined, brand: string) => (list ?? []).find((b) => same(b.brand, brand))?.models.map((m) => m.model) ?? []

/** O modelo na lista, ou `null` se a marca ou o modelo não estão lá (o cadastro passa e nasce um pedido de inclusão). */
export function catalogEntry(list: CatalogBrand[] | undefined, brand: string, model: string): CatalogModelEntry | null {
  if (!brand.trim() || !model.trim()) return null
  return (list ?? []).find((b) => same(b.brand, brand))?.models.find((m) => same(m.model, model)) ?? null
}

/** O problema com o ano de fabrico, com as mensagens da API, ou `null`. */
export function manufactureYearProblem(year: number, now = new Date()): string | null {
  if (!year) return 'Indique o ano do carro.'
  if (year > now.getFullYear()) return 'O ano do carro não pode ser no futuro.'
  if (now.getFullYear() - year > MAX_CAR_AGE) return `O carro tem mais de ${MAX_CAR_AGE} anos: só são aceites carros até ${MAX_CAR_AGE} anos.`
  return null
}

/** As categorias que o carro faz: as do modelo na lista, se tiver até 8 anos. */
export function carCategories(entry: CatalogModelEntry | null, year: number, now = new Date()): Category[] {
  if (!entry || manufactureYearProblem(year, now)) return []
  return entry.categories
}
