import type { AuditEntry } from '@/shared/api/types'

export async function sha256Hex(data: string | ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** JSON com chaves ordenadas: o mesmo objeto produz sempre o mesmo hash. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const obj = value as Record<string, unknown>
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
    .join(',')}}`
}

export const GENESIS = '0'.repeat(64)

type EntryBody = Omit<AuditEntry, 'hash'>

export function entryHash(e: EntryBody): Promise<string> {
  const { prevHash, ...rest } = e
  return sha256Hex(prevHash + canonicalJson(rest))
}

/** audit_log é só INSERT e cada linha guarda o hash da anterior: alterar uma linha quebra a cadeia daí em diante. */
export async function verifyChain(entries: AuditEntry[]): Promise<{ ok: boolean; brokenAt: number | null; checked: number }> {
  const sorted = [...entries].sort((a, b) => a.seq - b.seq)
  let prev = GENESIS
  for (const e of sorted) {
    const { hash, ...body } = e
    if (e.prevHash !== prev || (await entryHash(body)) !== hash) return { ok: false, brokenAt: e.seq, checked: sorted.length }
    prev = hash
  }
  return { ok: true, brokenAt: null, checked: sorted.length }
}
