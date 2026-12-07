import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, Check, CircleAlert, RotateCcw, ShieldCheck } from 'lucide-react'
import { API_MODE } from '@/shared/api/client'
import type { CapturePackage, PhotoAngle } from '@/shared/api/types'
import { deviceNowIso } from '@/shared/lib/clock'
import { carPhoto } from '@/shared/lib/carArt'
import { dateTime } from '@/shared/lib/format'
import { Button, cn, Modal, Notice } from '@/shared/ui/kit'
import { toast } from '@/shared/ui/feedback'
import { buildCapture, isNative, nativePhoto } from './device'
import { ANGLE_LABEL } from './proof'

interface Shot {
  angle: PhotoAngle
  dataUrl: string
  capturedAt: string
}

const MAX_W = 960

/** Imagem de demonstração quando o navegador não tem câmara (só no modo mock). */
async function demoImage(angle: PhotoAngle, plate: string, wrap: { color: string; text: string } | null, damage: boolean): Promise<string> {
  const img = new Image()
  img.src = carPhoto({ angle, plate, wrapColor: wrap?.color, brandText: wrap?.text, damage, seed: Math.floor(Math.random() * 50) })
  await img.decode()
  const c = document.createElement('canvas')
  c.width = 960
  c.height = 660
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0, c.width, c.height)
  ctx.fillStyle = 'rgba(4,20,45,.72)'
  ctx.fillRect(0, c.height - 44, c.width, 44)
  ctx.fillStyle = '#fff'
  ctx.font = '600 20px Inter, Arial'
  ctx.fillText(
    `Captura de demonstração · ${ANGLE_LABEL[angle]} · ${new Date(deviceNowIso()).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' })}`,
    16,
    c.height - 15,
  )
  return c.toDataURL('image/jpeg', 0.72)
}

function snapshot(video: HTMLVideoElement): string {
  const scale = Math.min(1, MAX_W / video.videoWidth)
  const c = document.createElement('canvas')
  c.width = Math.round(video.videoWidth * scale)
  c.height = Math.round(video.videoHeight * scale)
  c.getContext('2d')!.drawImage(video, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.72)
}

/**
 * Captura guiada por ângulo, só pela câmara (sem galeria). Cada foto sai com nonce, GPS, horário,
 * SHA-256 e assinatura do dispositivo; o servidor confere tudo e grava o horário de receção.
 */
export function CameraCapture({
  open,
  onClose,
  angles,
  title,
  subtitle,
  plate = 'AA-00-AA',
  demoWrap = null,
  demoDamage = false,
  onDone,
  busy,
}: {
  open: boolean
  onClose: () => void
  angles: PhotoAngle[]
  title: string
  subtitle?: string
  plate?: string
  demoWrap?: { color: string; text: string } | null
  demoDamage?: boolean
  onDone: (packages: CapturePackage[]) => Promise<unknown> | void
  busy?: boolean
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [shots, setShots] = useState<Shot[]>([])
  const [camState, setCamState] = useState<'idle' | 'starting' | 'live' | 'unavailable'>('idle')
  const [signing, setSigning] = useState(false)
  const current = angles[shots.length]
  const complete = shots.length === angles.length

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }, [])

  useEffect(() => {
    if (!open) {
      stop()
      setShots([])
      setCamState('idle')
      return
    }
    if (isNative()) return
    let cancelled = false
    setCamState('starting')
    // Sem resposta ao pedido de permissão em 4 s: segue como câmara indisponível.
    const giveUp = setTimeout(() => setCamState((s) => (s === 'starting' ? 'unavailable' : s)), 4000)
    // Sem mediaDevices (http sem TLS, browsers antigos): câmara indisponível.
    const media = navigator.mediaDevices as MediaDevices | undefined
    if (!media) setCamState('unavailable')
    else
      void media
        .getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
        .then((s) => {
          if (cancelled) return s.getTracks().forEach((t) => t.stop())
          streamRef.current = s
          if (videoRef.current) {
            videoRef.current.srcObject = s
            void videoRef.current.play()
          }
          setCamState('live')
        })
        .catch(() => !cancelled && setCamState('unavailable'))
    return () => {
      cancelled = true
      clearTimeout(giveUp)
      stop()
    }
  }, [open, stop])

  const take = async () => {
    if (!current) return
    try {
      let dataUrl: string
      if (isNative()) dataUrl = await nativePhoto()
      else if (camState === 'live' && videoRef.current) dataUrl = snapshot(videoRef.current)
      else dataUrl = await demoImage(current, plate, demoWrap, demoDamage && shots.length === 0)
      setShots((s) => [...s, { angle: current, dataUrl, capturedAt: deviceNowIso() }])
    } catch {
      toast.error('Não foi possível usar a câmara')
    }
  }

  const finish = async () => {
    setSigning(true)
    try {
      const packages: CapturePackage[] = []
      for (const s of shots) packages.push(await buildCapture(s.dataUrl, s.angle, s.capturedAt))
      await onDone(packages)
    } catch (e) {
      toast.fromError(e)
    } finally {
      setSigning(false)
    }
  }

  const canUseDemo = API_MODE === 'mock'

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      wide
      footer={
        <>
          {shots.length > 0 && !complete && (
            <Button variant="ghost" icon={<RotateCcw className="size-4" />} onClick={() => setShots((s) => s.slice(0, -1))}>
              Repetir anterior
            </Button>
          )}
          {complete ? (
            <Button icon={<ShieldCheck className="size-4" />} loading={signing || busy} onClick={finish}>
              Assinar e enviar {shots.length} foto{shots.length > 1 ? 's' : ''}
            </Button>
          ) : (
            <Button
              icon={<Camera className="size-4" />}
              onClick={take}
              disabled={camState === 'starting' || (camState === 'unavailable' && !canUseDemo && !isNative())}
            >
              {isNative() ? 'Abrir câmara' : camState === 'live' ? 'Tirar foto' : 'Capturar (demonstração)'} · {current ? ANGLE_LABEL[current] : ''}
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-[1fr_200px]">
        <div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-navy">
            {!isNative() && <video ref={videoRef} playsInline muted className={cn('h-full w-full object-cover', camState !== 'live' && 'hidden')} />}
            {camState !== 'live' && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center text-white/80">
                {complete ? (
                  <div>
                    <Check className="mx-auto mb-2 size-8 text-turquoise" />
                    <p className="text-sm">Todas as fotos capturadas.</p>
                  </div>
                ) : camState === 'unavailable' ? (
                  <div className="max-w-xs">
                    <CircleAlert className="mx-auto mb-2 size-7 text-turquoise" />
                    <p className="text-sm font-semibold text-white">Câmara indisponível neste navegador</p>
                    <p className="mt-1 text-[12px]">
                      {canUseDemo
                        ? 'Na demonstração é gerada uma imagem ilustrativa, com a mesma prova de captura.'
                        : 'Instale a app Via Media para tirar as fotografias.'}
                    </p>
                  </div>
                ) : (
                  <Camera className="size-8 text-turquoise" />
                )}
              </div>
            )}
            {current && (
              <div className="absolute top-3 left-3 rounded-full bg-navy/80 px-3 py-1 text-[12px] font-semibold text-white">
                {shots.length + 1}/{angles.length} · {ANGLE_LABEL[current]}
              </div>
            )}
          </div>
          <Notice tone="neutral" className="mt-3" icon={<ShieldCheck className="size-4" />}>
            Só pela câmara: a galeria está bloqueada. Cada foto leva nonce de uso único, GPS, horário e SHA-256, assinados por este dispositivo.
          </Notice>
        </div>
        <ol className="grid grid-cols-2 gap-2 md:grid-cols-1">
          {angles.map((a, i) => {
            const shot = shots[i]
            return (
              <li
                key={a + i}
                className={cn('flex items-center gap-2 rounded-lg border p-1.5', i === shots.length ? 'border-electric bg-electric-50' : 'border-line')}
              >
                {shot ? (
                  <img src={shot.dataUrl} alt="" className="h-10 w-14 rounded object-cover" />
                ) : (
                  <span className="grid h-10 w-14 place-items-center rounded bg-surface text-[11px] font-bold text-muted">{i + 1}</span>
                )}
                <span className="min-w-0 text-[12px]">
                  <span className="block font-semibold text-navy">{ANGLE_LABEL[a]}</span>
                  {shot && <span className="text-muted">{dateTime(shot.capturedAt)}</span>}
                </span>
              </li>
            )
          })}
        </ol>
      </div>
    </Modal>
  )
}
