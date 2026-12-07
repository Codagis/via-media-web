import { API_MODE } from '@/shared/api/client'
import { num, relative } from '@/shared/lib/format'
import { isNative } from '@/shared/native/device'
import { Button, Card, CardBody, CardHeader, Loading, Notice } from '@/shared/ui/kit'
import { MapPin, Radio, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useTracking } from './container'
import './style.css'

export default function Tracking() {
  const { now, fleetDriver, t, isLoading, last, consent, sendBatch } = useTracking()
  if (isLoading || !t) return <Loading />
  const reasons: Record<string, string> = {
    PRECISAO_BAIXA: 'precisão > 100 m',
    VELOCIDADE_IMPOSSIVEL: 'velocidade > 200 km/h',
    LOCALIZACAO_SIMULADA: 'localização simulada',
    FORA_DE_ORDEM: 'fora de ordem',
  }
  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <div className="bg-navy p-5 text-white">
          <p className="text-[12px] font-semibold tracking-wide text-turquoise uppercase">Quilómetros</p>
          <div className="mt-1 flex items-end gap-6">
            <div>
              <p className="tabular text-[34px] leading-none font-bold">{num(t.kmToday, 1)}</p>
              <p className="text-[12px] text-white/60">hoje</p>
            </div>
            <div>
              <p className="tabular text-[22px] leading-none font-bold">{num(t.kmTotal)}</p>
              <p className="text-[12px] text-white/60">na campanha</p>
            </div>
          </div>
          <p className="mt-3 text-[12px] text-white/70">{t.activeCampaignTitle ?? 'Sem campanha ativa'}</p>
        </div>
        <CardBody className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">Partilhar localização</p>
              <p className="text-[12px] text-muted">Só durante campanhas ativas. Vê sempre quando está a ser registado.</p>
            </div>
            <button
              role="switch"
              aria-checked={t.consent}
              onClick={() => consent.mutate(!t.consent)}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${t.consent ? 'bg-ok' : 'bg-navy/15'}`}
            >
              <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${t.consent ? 'left-[22px]' : 'left-0.5'}`} />
            </button>
          </div>
          {t.trackingAllowed ? (
            <Notice tone="green" icon={<Radio className="size-4" />}>
              A registar: lotes de pontos a cada 30–60 s. Último envio {relative(t.lastBatchAt, now)}.
            </Notice>
          ) : t.activeCampaignVehicleId ? (
            <Notice tone="red" icon={<TriangleAlert className="size-4" />} title="Alerta: localização desligada">
              Está numa campanha ativa: com a localização desligada, os quilómetros deixam de contar.{' '}
              {fleetDriver ? 'O gestor da frota e a Via Media são avisados.' : 'A Via Media é avisada.'} Ligue a partilha de localização acima.
            </Notice>
          ) : (
            <Notice tone="neutral">A localização não é recolhida fora de campanhas ativas.</Notice>
          )}
          {t.trackingAllowed && (
            <Button block variant="secondary" icon={<MapPin className="size-4" />} onClick={() => sendBatch()}>
              {isNative() || API_MODE === 'http' ? 'Enviar lote agora' : 'Simular trajeto de 10 min (demo)'}
            </Button>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Qualidade dos dados" icon={<ShieldCheck className="size-4" />} subtitle="Filtros antifraude aplicados pelo servidor" />
        <CardBody className="space-y-2 text-[13px]">
          <div className="flex justify-between">
            <span className="text-muted">Pontos aceites</span>
            <span className="tabular font-semibold">{num(t.acceptedPoints)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Pontos rejeitados</span>
            <span className="tabular font-semibold">{num(t.rejectedPoints)}</span>
          </div>
          {Object.entries(t.rejectedReasons).map(([k, v]) => (
            <div key={k} className="flex justify-between pl-3 text-[12px]">
              <span className="text-muted">· {reasons[k] ?? k}</span>
              <span className="tabular">{v}</span>
            </div>
          ))}
          {last && (
            <p className="border-t border-line pt-2 text-[12px] text-muted">
              Último lote: {last.accepted} aceites, {Object.values(last.rejected).reduce((s, n) => s + n, 0)} rejeitados, {num(last.km, 2)} km.
            </p>
          )}
        </CardBody>
      </Card>
    </div>
  )
}
