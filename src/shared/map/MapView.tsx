import { useEffect, useRef, useState } from 'react'
import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl'
import type { FeatureCollection } from 'geojson'
import 'maplibre-gl/dist/maplibre-gl.css'
import { cn } from '@/shared/ui/kit'

export interface MapPoint {
  id: string
  lat: number
  lng: number
  /** raio relativo (0–1) para círculos proporcionais; ausente = marcador de veículo */
  weight?: number
  label?: string
  color?: string
  /** Texto ao passar o rato (ou tocar) no ponto, por exemplo a matrícula e a quilometragem. */
  tooltip?: string
}

// Estilo vetorial livre (OpenFreeMap). Sem rede, o mapa mostra só os pontos sobre fundo neutro.
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
const FALLBACK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#eef2f8' } }],
}

const toGeoJson = (points: MapPoint[]): FeatureCollection => ({
  type: 'FeatureCollection',
  features: points.map((p) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
    properties: {
      id: p.id,
      weight: p.weight ?? 0,
      label: p.label ?? '',
      color: p.color ?? '#0876F3',
      isVehicle: p.weight === undefined,
      tooltip: p.tooltip ?? '',
    },
  })),
})

export function MapView({
  points,
  center = [-8.4, 39.6],
  zoom = 5.6,
  className,
  onSelect,
  fitToPoints,
}: {
  points: MapPoint[]
  center?: [number, number]
  zoom?: number
  className?: string
  onSelect?: (id: string) => void
  fitToPoints?: boolean
}) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<MLMap | null>(null)
  const [ready, setReady] = useState(false)
  const latest = useRef(points)
  latest.current = points

  useEffect(() => {
    if (!el.current) return
    let usedFallback = false
    const m = new maplibregl.Map({ container: el.current, style: STYLE_URL, center, zoom, attributionControl: { compact: true } })
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    const setup = () => {
      if (m.getSource('pts')) return
      m.addSource('pts', { type: 'geojson', data: toGeoJson(latest.current) })
      m.addLayer({
        id: 'pts-circle',
        type: 'circle',
        source: 'pts',
        paint: {
          'circle-color': ['get', 'color'],
          'circle-opacity': ['case', ['get', 'isVehicle'], 0.95, 0.28],
          'circle-stroke-color': ['case', ['get', 'isVehicle'], '#ffffff', ['get', 'color']],
          'circle-stroke-width': ['case', ['get', 'isVehicle'], 2.5, 1.5],
          'circle-radius': ['case', ['get', 'isVehicle'], 7, ['+', 10, ['*', 34, ['sqrt', ['get', 'weight']]]]],
        },
      })
      m.addLayer({
        id: 'pts-label',
        type: 'symbol',
        source: 'pts',
        filter: ['!', ['get', 'isVehicle']],
        layout: { 'text-field': ['get', 'label'], 'text-size': 12, 'text-font': ['Noto Sans Bold'], 'text-allow-overlap': true },
        paint: { 'text-color': '#04142D', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
      })
      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'vm-map-tip' })
      const showTip = (e: maplibregl.MapLayerMouseEvent) => {
        const tip = e.features?.[0]?.properties?.tooltip
        if (tip) popup.setLngLat(e.lngLat).setText(String(tip)).addTo(m)
      }
      m.on('click', 'pts-circle', (e) => {
        const id = e.features?.[0]?.properties?.id
        if (id && onSelect) onSelect(String(id))
        // No telemóvel não há "passar o rato": tocar no ponto mostra a mesma informação.
        showTip(e)
      })
      m.on('mousemove', 'pts-circle', showTip)
      m.on('mouseenter', 'pts-circle', () => (m.getCanvas().style.cursor = onSelect ? 'pointer' : ''))
      m.on('mouseleave', 'pts-circle', () => {
        m.getCanvas().style.cursor = ''
        popup.remove()
      })
      setReady(true)
    }
    m.on('load', setup)
    m.on('error', () => {
      if (usedFallback || m.loaded()) return
      usedFallback = true
      m.setStyle(FALLBACK_STYLE)
      m.once('styledata', setup)
    })
    map.current = m
    return () => {
      m.remove()
      map.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    ;(m.getSource('pts') as GeoJSONSource | undefined)?.setData(toGeoJson(points))
    if (fitToPoints && points.length) {
      const b = new maplibregl.LngLatBounds()
      points.forEach((p) => b.extend([p.lng, p.lat]))
      m.fitBounds(b, { padding: 60, maxZoom: 12, duration: 600 })
    }
  }, [points, ready, fitToPoints])

  return <div ref={el} className={cn('h-[420px] w-full overflow-hidden rounded-xl border border-line bg-[#eef2f8]', className)} />
}
