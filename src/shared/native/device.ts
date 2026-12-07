import { Capacitor } from '@capacitor/core'
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera'
import { Geolocation } from '@capacitor/geolocation'
import { API_MODE } from '@/shared/api/client'
import { endpoints } from '@/shared/api/endpoints'
import type { CapturePackage, GpsPoint, PhotoAngle } from '@/shared/api/types'
import { deviceNowIso } from '@/shared/lib/clock'
import { captureMessage, ECDSA, ECDSA_SIGN, toBase64 } from './proof'

export const isNative = () => Capacitor.isNativePlatform()
export const platform = (): CapturePackage['platform'] => (Capacitor.getPlatform() as CapturePackage['platform']) ?? 'web'

// --- chave do dispositivo ---------------------------------------------------------------------------
// No app, a chave vive no Android Keystore / iOS Secure Enclave com atestação (Play Integrity / App Attest).
// Na web é um par ECDSA P-256 não exportável, criado por sessão.
let keyPair: Promise<CryptoKeyPair> | null = null
const deviceKey = () => (keyPair ??= crypto.subtle.generateKey(ECDSA, false, ['sign', 'verify']) as Promise<CryptoKeyPair>)

async function sha256OfDataUrl(dataUrl: string) {
  const buf = await (await fetch(dataUrl)).arrayBuffer()
  const d = await crypto.subtle.digest('SHA-256', buf)
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Câmara nativa, sem galeria. Na web a captura é feita pelo componente CameraCapture (getUserMedia). */
export async function nativePhoto(): Promise<string> {
  const photo = await Camera.getPhoto({
    source: CameraSource.Camera,
    resultType: CameraResultType.DataUrl,
    quality: 70,
    width: 1280,
    saveToGallery: false,
    correctOrientation: true,
  })
  return photo.dataUrl!
}

// --- localização -----------------------------------------------------------------------------------

const DEMO_SITE = { lat: 38.8309, lng: -9.1685 } // WrapPro Oficina, Loures (dados de demonstração)

export async function currentPosition(near = DEMO_SITE): Promise<{ lat: number; lng: number; accuracy: number; simulated: boolean } | null> {
  if (API_MODE === 'mock' && !isNative()) {
    return { lat: near.lat + (Math.random() - 0.5) * 0.002, lng: near.lng + (Math.random() - 0.5) * 0.002, accuracy: 8 + Math.random() * 6, simulated: true }
  }
  try {
    if (isNative()) {
      const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 8000 })
      return { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, simulated: false }
    }
    const p = await new Promise<GeolocationPosition>((res, rej) =>
      navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 8000 }),
    )
    return { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, simulated: false }
  } catch {
    return null
  }
}

/**
 * Pacote de prova de captura (9.4): pede nonce, junta GPS + horário + SHA-256 e assina com a chave do dispositivo.
 */
export async function buildCapture(imageDataUrl: string, angle: PhotoAngle, capturedAt = deviceNowIso()): Promise<CapturePackage> {
  const [{ nonce }, gps, sha256, keys] = await Promise.all([endpoints.nonce(), currentPosition(), sha256OfDataUrl(imageDataUrl), deviceKey()])
  const pkg = {
    angle,
    imageDataUrl,
    sha256,
    nonce,
    capturedAt,
    gps: gps ? { lat: gps.lat, lng: gps.lng, accuracy: gps.accuracy } : null,
    mockLocation: false,
    platform: platform(),
  }
  const signature = await crypto.subtle.sign(ECDSA_SIGN, keys.privateKey, new TextEncoder().encode(captureMessage(pkg)))
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', keys.publicKey)
  return { ...pkg, signature: toBase64(signature), publicKeyJwk }
}

// --- trajeto simulado (demonstração) -------------------------------------------------------------------

/** Lote de pontos a cada 30 s ao longo de um trajeto urbano; inclui 1 ponto de baixa precisão para mostrar o filtro antifraude. */
export function simulatedBatch(from: { lat: number; lng: number } | null, startIso: string, n = 20): GpsPoint[] {
  let lat = from?.lat ?? 38.7223 + (Math.random() - 0.5) * 0.05
  let lng = from?.lng ?? -9.1393 + (Math.random() - 0.5) * 0.05
  let heading = Math.random() * Math.PI * 2
  const t0 = Date.parse(startIso)
  const points: GpsPoint[] = []
  for (let i = 0; i < n; i++) {
    heading += (Math.random() - 0.5) * 0.6
    const kmh = 18 + Math.random() * 42
    const km = (kmh * 30) / 3600
    lat += (km / 111) * Math.cos(heading)
    lng += (km / (111 * Math.cos((lat * Math.PI) / 180))) * Math.sin(heading)
    points.push({
      lat,
      lng,
      recordedAt: new Date(t0 + (i + 1) * 30_000).toISOString(),
      speedKmh: Math.round(kmh),
      accuracyM: i === n - 3 ? 180 : 5 + Math.random() * 12,
    })
  }
  return points
}
