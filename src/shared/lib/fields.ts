// Regras dos campos, as mesmas dos formulários da Austera: o ecrã formata enquanto se escreve
// e a API volta a validar com as mesmas funções.

export const onlyDigits = (v: string, max?: number) => {
  const d = String(v ?? '').replace(/\D/g, '')
  return max ? d.slice(0, max) : d
}

/** Primeira letra maiúscula, como na Austera ("rua da prata" → "Rua da prata"). */
export function capitalizeFirst(v: string) {
  const s = String(v ?? '')
  const i = s.search(/[A-Za-zÀ-ÖØ-öø-ÿ]/)
  return i < 0 ? s : s.slice(0, i) + s.charAt(i).toUpperCase() + s.slice(i + 1)
}

// --- NIF / NIPC -----------------------------------------------------------------------------------

/** NIF português: 9 algarismos com dígito de controlo mod 11. */
export function isValidNif(raw: string): boolean {
  const nif = onlyDigits(raw)
  // Pessoas: 1, 2 e 3 (o 3 começou a ser atribuído quando os 2 se esgotaram). Empresas e outros: 5, 6, 8, 9 e os prefixos de dois algarismos.
  if (!/^[1235689]\d{8}$/.test(nif) && !/^(45|70|71|72|74|75|77|79|90|91|98|99)\d{7}$/.test(nif)) return false
  const sum = nif
    .slice(0, 8)
    .split('')
    .reduce((acc, d, i) => acc + Number(d) * (9 - i), 0)
  const mod = sum % 11
  return (mod < 2 ? 0 : 11 - mod) === Number(nif[8])
}

/** O que está mal no NIF, para a pessoa saber o que corrigir; vazio se está certo. */
export function nifProblem(raw: string, label = 'O NIF'): string {
  const d = onlyDigits(raw)
  if (!d) return ''
  if (d.length < 9) {
    const n = 9 - d.length
    return `${label} tem de ter 9 algarismos: falta${n > 1 ? 'm' : ''} ${n}.`
  }
  if (isValidNif(d)) return ''
  return `${label} ${d} não existe: o último algarismo não corresponde aos anteriores. Confirme no Cartão de Cidadão ou nas Finanças.`
}

// --- IBAN -----------------------------------------------------------------------------------------

export const IBAN_MAX = 25

/** IBAN: validação ISO 13616 (mod 97), no máximo 25 caracteres. */
export function isValidIban(raw: string): boolean {
  const iban = raw.replace(/\s+/g, '').toUpperCase()
  if (iban.length > IBAN_MAX || !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false
  if (iban.startsWith('PT') && iban.length !== 25) return false
  return mod97(iban.slice(4) + iban.slice(0, 4)) === 1
}

export function mod97(s: string): number {
  let rem = 0
  for (const ch of s) {
    const v = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch
    for (const d of v) rem = (rem * 10 + Number(d)) % 97
  }
  return rem
}

/** Formato de leitura PT: 4 · 4 · 4 · 11 · 2 (PT50 0035 0000 00000000000 00). */
export function maskIban(v: string): string {
  const norm = String(v ?? '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, IBAN_MAX)
  const parts: string[] = []
  let i = 0
  for (const len of [4, 4, 4, 11, 2]) {
    if (i >= norm.length) break
    parts.push(norm.slice(i, i + len))
    i += len
  }
  return parts.join(' ')
}

export const compactIban = (v: string) =>
  String(v ?? '')
    .replace(/\s+/g, '')
    .toUpperCase()

// --- código postal, matrícula ---------------------------------------------------------------------

export function maskPostalCode(v: string) {
  const d = onlyDigits(v, 7)
  return d.length <= 4 ? d : `${d.slice(0, 4)}-${d.slice(4)}`
}
export const isPostalCode = (v: string) => /^\d{4}-\d{3}$/.test(String(v ?? '').trim())

/** Matrícula portuguesa: 6 letras ou algarismos em maiúsculas, XX-XX-XX. */
export function maskPlate(v: string) {
  const c = String(v ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6)
  if (c.length <= 2) return c
  if (c.length <= 4) return `${c.slice(0, 2)}-${c.slice(2)}`
  return `${c.slice(0, 2)}-${c.slice(2, 4)}-${c.slice(4)}`
}
export const isPlate = (v: string) =>
  /^[A-Z0-9]{2}-[A-Z0-9]{2}-[A-Z0-9]{2}$/.test(
    String(v ?? '')
      .trim()
      .toUpperCase(),
  )

// --- telefone com indicativo ----------------------------------------------------------------------

/** Indicativo, sigla do país e nome (a sigla é o que aparece no campo fechado). */
export const PHONE_CODES: [string, string, string][] = [
  ['351', 'PT', 'Portugal'],
  ['55', 'BR', 'Brasil'],
  ['34', 'ES', 'Espanha'],
  ['33', 'FR', 'França'],
  ['44', 'GB', 'Reino Unido'],
  ['49', 'DE', 'Alemanha'],
  ['41', 'CH', 'Suíça'],
  ['32', 'BE', 'Bélgica'],
  ['352', 'LU', 'Luxemburgo'],
  ['244', 'AO', 'Angola'],
  ['238', 'CV', 'Cabo Verde'],
  ['258', 'MZ', 'Moçambique'],
]

/** "+351 912 345 678" → indicativo e número nacional só com algarismos. */
export function phoneParts(v: string): { code: string; national: string } {
  const s = String(v ?? '').trim()
  const m = s.match(/^\+(\d{1,3})\s*(.*)$/)
  if (m) {
    const code = PHONE_CODES.find(([c]) => s.replace(/\s+/g, '').startsWith(`+${c}`))?.[0] ?? m[1]
    return { code, national: onlyDigits(s.replace(/\s+/g, '').slice(code.length + 1), 12) }
  }
  return { code: '351', national: onlyDigits(s, 12) }
}

/** Sem número, guarda só o indicativo escolhido (Portugal é o padrão e fica vazio). */
export const joinPhone = (code: string, national: string) => (national ? `+${code} ${national}` : code === '351' ? '' : `+${code}`)

/** Número nacional entre 9 e 12 algarismos, sem começar por 0 (regra da Austera). */
export function phoneProblem(v: string): string {
  const { national } = phoneParts(v)
  if (!national) return 'Indique o telefone.'
  if (national.startsWith('0')) return 'O número não pode começar por 0.'
  if (national.length < 9 || national.length > 12) return 'O número deve ter entre 9 e 12 algarismos (sem o indicativo).'
  return ''
}

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v ?? '').trim())

// --- IVA ------------------------------------------------------------------------------------------

export const VAT_RATE = 0.23
export const withVat = (net: number) => Math.round(net * (1 + VAT_RATE) * 100) / 100
