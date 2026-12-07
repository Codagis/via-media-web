import { API_MODE } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import { hasAnyRole, useMe } from '@/shared/auth/session'
import { deviceNowIso, useNow } from '@/shared/lib/clock'
import { num } from '@/shared/lib/format'
import { simulatedBatch } from '@/shared/native/device'
import { toast, useAction } from '@/shared/ui/feedback'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

/** Estado e ações de Tracking. */
export function useTracking() {
  const qc = useQueryClient()
  const now = useNow(5000)
  const fleetDriver = hasAnyRole(useMe().data, ['FLEET_DRIVER'])
  const { data: t, isLoading } = useQuery({ queryKey: qk.tracking, queryFn: endpoints.tracking })
  const [last, setLast] = useState<{ accepted: number; rejected: Record<string, number>; km: number } | null>(null)
  const lastPoint = useRef<{ lat: number; lng: number; recordedAt: string } | null>(null)
  const consent = useAction((v: boolean) => endpoints.trackingConsent(v), {
    invalidate: [qk.tracking],
    success: (r) => (r.consent ? 'Localização ativada' : 'Localização desligada'),
  })
  const sendBatch = async (quiet = false) => {
    try {
      // cada lote continua do último ponto enviado (o servidor rejeita pontos fora de ordem)
      const start = lastPoint.current?.recordedAt ?? new Date(Date.parse(deviceNowIso()) - 10 * 60_000).toISOString()
      const points = simulatedBatch(lastPoint.current, start, 20)
      const r = await endpoints.trackingBatch(points)
      lastPoint.current = points.at(-1)!
      setLast(r)
      qc.invalidateQueries({ queryKey: qk.tracking })
      if (!quiet) toast.success(`Lote enviado: ${r.accepted} pontos, ${num(r.km, 2)} km`)
    } catch (e) {
      if (!quiet) toast.fromError(e)
    }
  }
  useEffect(() => {
    if (!t?.trackingAllowed || API_MODE !== 'mock') return
    const timer = setInterval(() => void sendBatch(true), 30_000)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t?.trackingAllowed])
  return { now, fleetDriver, t, isLoading, last, consent, sendBatch }
}
