import type { GpsPoint } from '@/shared/api/types'

const R = 6371

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export type RejectReason = 'VELOCIDADE_IMPOSSIVEL' | 'PRECISAO_BAIXA' | 'LOCALIZACAO_SIMULADA' | 'FORA_DE_ORDEM'

/**
 * Filtros antifraude da ingestão (6.6): velocidade > 200 km/h entre pontos, precisão > 100 m, mock location.
 * Devolve os pontos aceites, a distância percorrida entre eles e as rejeições por motivo.
 */
export function filterAndMeasure(points: GpsPoint[], previous: GpsPoint | null) {
  const accepted: GpsPoint[] = []
  const rejected: Record<RejectReason, number> = {
    VELOCIDADE_IMPOSSIVEL: 0,
    PRECISAO_BAIXA: 0,
    LOCALIZACAO_SIMULADA: 0,
    FORA_DE_ORDEM: 0,
  }
  let km = 0
  let last = previous
  const sorted = [...points].sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt))
  for (const p of sorted) {
    if (p.mock) {
      rejected.LOCALIZACAO_SIMULADA++
      continue
    }
    if (p.accuracyM > 100) {
      rejected.PRECISAO_BAIXA++
      continue
    }
    if (last) {
      const hours = (Date.parse(p.recordedAt) - Date.parse(last.recordedAt)) / 3_600_000
      if (hours <= 0) {
        rejected.FORA_DE_ORDEM++
        continue
      }
      const d = haversineKm(last, p)
      if (d / hours > 200) {
        rejected.VELOCIDADE_IMPOSSIVEL++
        continue
      }
      km += d
    }
    accepted.push(p)
    last = p
  }
  return { accepted, km: Math.round(km * 100) / 100, rejected }
}

/** Concelhos com centro aproximado, para atribuir quilómetros a "cidades percorridas". */
export const MUNICIPALITY_CENTERS: { city: string; district: string; lat: number; lng: number }[] = [
  { city: 'Lisboa', district: 'Lisboa', lat: 38.7223, lng: -9.1393 },
  { city: 'Oeiras', district: 'Lisboa', lat: 38.6979, lng: -9.3017 },
  { city: 'Cascais', district: 'Lisboa', lat: 38.6979, lng: -9.4215 },
  { city: 'Sintra', district: 'Lisboa', lat: 38.8029, lng: -9.3817 },
  { city: 'Amadora', district: 'Lisboa', lat: 38.7536, lng: -9.2302 },
  { city: 'Loures', district: 'Lisboa', lat: 38.8309, lng: -9.1685 },
  { city: 'Odivelas', district: 'Lisboa', lat: 38.7927, lng: -9.1838 },
  { city: 'Almada', district: 'Setúbal', lat: 38.6764, lng: -9.1651 },
  { city: 'Seixal', district: 'Setúbal', lat: 38.6402, lng: -9.1015 },
  { city: 'Setúbal', district: 'Setúbal', lat: 38.5244, lng: -8.8882 },
  { city: 'Porto', district: 'Porto', lat: 41.1579, lng: -8.6291 },
  { city: 'Vila Nova de Gaia', district: 'Porto', lat: 41.1239, lng: -8.6118 },
  { city: 'Matosinhos', district: 'Porto', lat: 41.1844, lng: -8.6963 },
  { city: 'Maia', district: 'Porto', lat: 41.2357, lng: -8.6199 },
  { city: 'Gondomar', district: 'Porto', lat: 41.1442, lng: -8.5325 },
]

export function nearestMunicipality(p: { lat: number; lng: number }): string {
  let best = MUNICIPALITY_CENTERS[0]
  let bestD = Infinity
  for (const m of MUNICIPALITY_CENTERS) {
    const d = haversineKm(p, m)
    if (d < bestD) {
      bestD = d
      best = m
    }
  }
  return best.city
}

export const DISTRICT_CENTERS: Record<string, { lat: number; lng: number }> = {
  Lisboa: { lat: 38.7223, lng: -9.1393 },
  Porto: { lat: 41.1579, lng: -8.6291 },
  Setúbal: { lat: 38.5244, lng: -8.8882 },
  Braga: { lat: 41.5454, lng: -8.4265 },
  Faro: { lat: 37.0194, lng: -7.9304 },
  Coimbra: { lat: 40.2033, lng: -8.4103 },
  Aveiro: { lat: 40.6405, lng: -8.6538 },
  Leiria: { lat: 39.7436, lng: -8.8071 },
}
