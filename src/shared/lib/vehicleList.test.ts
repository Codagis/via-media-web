import type { CatalogBrand, IndependentSignupInput } from '@/shared/api/types'
import { describe, expect, it } from 'vitest'
import { independentSignupErrors, independentSignupRequest, signupErrorGroup } from './signup'
import { brandsIn, carCategories, catalogEntry, manufactureYearProblem, modelsIn } from './vehicleList'

const NOW = new Date('2026-12-10T12:00:00Z')

const LIST: CatalogBrand[] = [
  { brand: 'Tesla', models: [{ model: 'Model 3', categories: ['STANDARD', 'GREEN', 'PLUS'] }] },
  { brand: 'Toyota', models: [{ model: 'Corolla', categories: ['STANDARD'] }] },
]

const VALID: IndependentSignupInput = {
  name: 'Ana Silva',
  email: 'ana@example.com',
  phone: '+351912345678',
  nif: '123456789',
  vatRegime: 'EXEMPT',
  iban: 'PT50000201231234567890154',
  vehicle: {
    plate: 'aa-00-bb',
    brand: 'Tesla',
    model: 'Model 3',
    manufactureYear: 2022,
    bodyType: 'SEDAN',
    district: 'Lisboa',
    municipality: 'Sintra',
    habitualZone: '  ',
    modelRequestNote: 'nota',
  },
  acceptedTerms: true,
}

describe('lista de veículos da API (T-00.03)', () => {
  it('marcas, modelos e o modelo na lista, sem contar maiúsculas nem espaços', () => {
    expect(brandsIn(LIST)).toEqual(['Tesla', 'Toyota'])
    expect(modelsIn(LIST, ' tesla ')).toEqual(['Model 3'])
    expect(modelsIn(undefined, 'Tesla')).toEqual([])
    expect(catalogEntry(LIST, 'TESLA', 'model 3')?.categories).toEqual(['STANDARD', 'GREEN', 'PLUS'])
    expect(catalogEntry(LIST, 'Tesla', 'Model Y')).toBeNull()
    expect(catalogEntry(LIST, '', '')).toBeNull()
  })

  it('o ano: obrigatório, não no futuro e até 8 anos', () => {
    expect(manufactureYearProblem(0, NOW)).toBe('Indique o ano do carro.')
    expect(manufactureYearProblem(2027, NOW)).toBe('O ano do carro não pode ser no futuro.')
    expect(manufactureYearProblem(2017, NOW)).toMatch(/mais de 8 anos/)
    expect(manufactureYearProblem(2018, NOW)).toBeNull()
  })

  it('as categorias são as do modelo, só com um ano aceite', () => {
    const e = catalogEntry(LIST, 'Tesla', 'Model 3')
    expect(carCategories(e, 2022, NOW)).toEqual(['STANDARD', 'GREEN', 'PLUS'])
    expect(carCategories(e, 2010, NOW)).toEqual([])
    expect(carCategories(null, 2022, NOW)).toEqual([])
  })
})

describe('cadastro do motorista independente (T-00.03)', () => {
  it('dados válidos não têm erros', () => {
    expect(independentSignupErrors(VALID, NOW)).toEqual({})
  })

  it('critério 2: o NIF de uma empresa é recusado com a mensagem da API', () => {
    const e = independentSignupErrors({ ...VALID, nif: '503504564' }, NOW)
    expect(e.nif).toBe('Indique o seu NIF pessoal (começa por 1, 2 ou 3): o NIF de uma empresa não é aceite.')
  })

  it('os erros do veículo vêm com as chaves da API (vehicle.*)', () => {
    const e = independentSignupErrors({ ...VALID, vehicle: { ...VALID.vehicle, plate: '', brand: '', manufactureYear: 2010, bodyType: '', district: '' } }, NOW)
    expect(Object.keys(e).sort()).toEqual(['vehicle.bodyType', 'vehicle.brand', 'vehicle.district', 'vehicle.manufactureYear', 'vehicle.plate'])
  })

  it('termos, IBAN e e-mail', () => {
    const e = independentSignupErrors({ ...VALID, acceptedTerms: false, iban: 'PT00', email: 'x' }, NOW)
    expect(e.acceptedTerms).toBeTruthy()
    expect(e.iban).toMatch(/IBAN inválido/)
    expect(e.email).toBeTruthy()
  })

  it('o pedido: limpa os textos e só manda a observação com um modelo fora da lista', () => {
    const inList = independentSignupRequest(VALID, true)
    expect(inList.vehicle.plate).toBe('AA-00-BB')
    expect(inList.vehicle.habitualZone).toBeUndefined()
    expect(inList.vehicle.modelRequestNote).toBeUndefined()
    expect(independentSignupRequest(VALID, false).vehicle.modelRequestNote).toBe('nota')
  })

  it('no funil, o NIF e o IBAN do independente contam como dados pessoais e IBAN', () => {
    expect(signupErrorGroup(['nif'], true)).toBe('Dados pessoais')
    expect(signupErrorGroup(['iban'], true)).toBe('IBAN')
    expect(signupErrorGroup(['vehicle.plate'], true)).toBe('Veículo')
    expect(signupErrorGroup(['nif'])).toBe('Dados da empresa')
  })
})
