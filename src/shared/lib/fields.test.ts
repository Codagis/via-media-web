import { describe, expect, it } from 'vitest'
import { paginate } from '@/components/common/listTools'
import { isPlate, isPostalCode, isValidIban, isValidNif, maskPlate, maskPostalCode, phoneProblem } from './fields'

describe('validadores partilhados', () => {
  it('NIF: nove algarismos com o dígito de controlo certo', () => {
    expect(isValidNif('509999999')).toBe(true)
    expect(isValidNif('509 999 999')).toBe(true)
    expect(isValidNif('509999998')).toBe(false)
    expect(isValidNif('50999999')).toBe(false)
  })

  it('IBAN: estrutura e dígitos de controlo (módulo 97)', () => {
    expect(isValidIban('PT50 0002 0123 1234 5678 9015 4')).toBe(true)
    expect(isValidIban('PT50000201231234567890155')).toBe(false)
  })

  it('matrícula no formato XX-XX-XX', () => {
    expect(maskPlate('aa00bb')).toBe('AA-00-BB')
    expect(isPlate('AA-00-BB')).toBe(true)
    expect(isPlate('AA-00-B')).toBe(false)
  })

  it('código postal no formato 0000-000', () => {
    expect(maskPostalCode('1000001')).toBe('1000-001')
    expect(isPostalCode('1000-001')).toBe(true)
    expect(isPostalCode('1000001')).toBe(false)
  })

  it('telefone: 9 a 12 algarismos sem o indicativo, sem começar por 0', () => {
    expect(phoneProblem('+351 912345678')).toBe('')
    expect(phoneProblem('+351 012345678')).not.toBe('')
    expect(phoneProblem('+351 9123')).not.toBe('')
  })
})

describe('paginação de listas', () => {
  const items = Array.from({ length: 45 }, (_, i) => i)

  it('corta a página pedida', () => {
    expect(paginate(items, 1, 20)).toEqual({ items: items.slice(20, 40), page: 1, size: 20, total: 45 })
  })

  it('fica na última página quando a pedida já não existe (ex.: depois de filtrar)', () => {
    expect(paginate(items, 9, 20).page).toBe(2)
    expect(paginate([], 3, 20)).toEqual({ items: [], page: 0, size: 20, total: 0 })
  })
})
