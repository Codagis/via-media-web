import { mod97 } from '@/shared/lib/fields'

// A validação de NIF e IBAN é a mesma no ecrã e na API.
export { isValidIban, isValidNif } from '@/shared/lib/fields'

/** Gera um IBAN PT com dígitos de controlo corretos (dados de demonstração). */
export function makePtIban(bban21: string): string {
  const check = 98 - mod97(bban21 + 'PT00')
  return `PT${String(check).padStart(2, '0')}${bban21}`
}

export function formatIban(iban: string | null | undefined): string {
  if (!iban) return '—'
  return iban
    .replace(/\s+/g, '')
    .replace(/(.{4})/g, '$1 ')
    .trim()
}

export function makeNif(prefix8: string): string {
  const sum = prefix8.split('').reduce((acc, d, i) => acc + Number(d) * (9 - i), 0)
  const mod = sum % 11
  return prefix8 + (mod < 2 ? 0 : 11 - mod)
}
