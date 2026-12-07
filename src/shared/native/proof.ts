import type { CapturePackage, PhotoAngle } from '@/shared/api/types'

/** Mensagem assinada pelo dispositivo: liga a imagem ao nonce, ao horário, ao GPS e ao ângulo. */
export function captureMessage(p: Pick<CapturePackage, 'sha256' | 'nonce' | 'capturedAt' | 'gps' | 'angle'>): string {
  const gps = p.gps ? `${p.gps.lat.toFixed(6)},${p.gps.lng.toFixed(6)}` : 'no-gps'
  return `${p.sha256}|${p.nonce}|${p.capturedAt}|${gps}|${p.angle}`
}

export const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' } as const
export const ECDSA_SIGN = { name: 'ECDSA', hash: 'SHA-256' } as const

export function toBase64(buf: ArrayBuffer): string {
  let s = ''
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b)
  return btoa(s)
}

export function fromBase64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

export async function verifyCapture(p: CapturePackage): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('jwk', p.publicKeyJwk, ECDSA, false, ['verify'])
    return await crypto.subtle.verify(ECDSA_SIGN, key, fromBase64(p.signature) as BufferSource, new TextEncoder().encode(captureMessage(p)))
  } catch {
    return false
  }
}

export const ANGLE_LABEL: Record<PhotoAngle, string> = {
  FRENTE: 'Frente',
  TRASEIRA: 'Traseira',
  LATERAL_ESQ: 'Lateral esquerda',
  LATERAL_DIR: 'Lateral direita',
  DETALHE: 'Detalhe',
}
