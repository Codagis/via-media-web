import { isCompanyType, plansState, visibleOptions } from '@/pages/signup/container'
import type { CompanySignupInput } from '@/shared/api/types'
import { describe, expect, it } from 'vitest'
import { companySignupErrors, companySignupRequest, signupErrorGroup } from './signup'

const valid: CompanySignupInput = {
  type: 'AGENCY',
  directBrand: false,
  companyName: 'Publicidade Exemplo, Lda.',
  nif: '503004642',
  companyEmail: 'geral@exemplo.pt',
  address: 'Rua do Exemplo 12',
  postalCode: '1000-100',
  district: 'Lisboa',
  municipality: 'Lisboa',
  name: 'Rita Fonseca',
  email: 'rita@exemplo.pt',
  phone: '+351 912345678',
  planId: '01930000-0000-7000-8000-000000000102',
  acceptedTerms: true,
}

describe('cadastro de empresa (T-00.02): regras iguais às da API', () => {
  it('um cadastro completo não tem erros', () => {
    expect(companySignupErrors(valid)).toEqual({})
    expect(companySignupErrors({ ...valid, type: 'FLEET', planId: undefined })).toEqual({})
  })

  it('critério 1: NIF inválido é recusado com a mensagem no campo', () => {
    expect(companySignupErrors({ ...valid, nif: '503004643' }).nif).toBe('NIF inválido: confira os algarismos.')
    expect(companySignupErrors({ ...valid, nif: '50300464' }).nif).toBe('O NIF tem 9 algarismos.')
    expect(companySignupErrors({ ...valid, nif: '' }).nif).toBe('Indique o NIF.')
  })

  it('critério 3: sem aceitar os termos, o cadastro não avança', () => {
    expect(companySignupErrors({ ...valid, acceptedTerms: false })).toEqual({
      acceptedTerms: 'Aceite os termos de uso e a política de privacidade para continuar.',
    })
  })

  it('campos obrigatórios e formatos, com as mensagens da API', () => {
    const e = companySignupErrors({ ...valid, companyName: ' ', companyEmail: 'x@', postalCode: '1000100', district: '', municipality: '', email: '' })
    expect(e).toMatchObject({
      companyName: 'Indique o nome da empresa.',
      companyEmail: 'E-mail inválido.',
      postalCode: 'Use o formato 1234-567.',
      district: 'Indique o distrito.',
      municipality: 'Indique o concelho.',
      email: 'Indique o e-mail do responsável.',
    })
    expect(companySignupErrors({ ...valid, companyName: 'a'.repeat(201) }).companyName).toBe('O nome tem no máximo 200 caracteres.')
  })

  it('agência e marca direta escolhem o plano; a frota não pode ser marca direta', () => {
    expect(companySignupErrors({ ...valid, planId: undefined }).planId).toBe('Escolha um dos planos disponíveis.')
    expect(companySignupErrors({ ...valid, directBrand: true, planId: undefined }).planId).toBeDefined()
    expect(companySignupErrors({ ...valid, type: 'FLEET', planId: undefined, directBrand: true }).directBrand).toBe(
      'Só uma empresa de publicidade pode ser uma marca com contrato direto.',
    )
  })

  it('o pedido segue limpo: NIF só com algarismos e, na frota, sem plano', () => {
    const body = companySignupRequest({ ...valid, type: 'FLEET', nif: '503 004 642', companyName: '  Frota  ', trackId: '', captchaToken: '' })
    expect(body.nif).toBe('503004642')
    expect(body.companyName).toBe('Frota')
    expect(body).not.toHaveProperty('planId')
    expect(body).not.toHaveProperty('trackId')
    expect(body).not.toHaveProperty('captchaToken')
    expect(body).not.toHaveProperty('password')
    expect(companySignupRequest({ ...valid, trackId: 't1' }).trackId).toBe('t1')
  })

  it('o funil regista a parte do formulário com o erro', () => {
    expect(signupErrorGroup(['nif'])).toBe('Dados da empresa')
    expect(signupErrorGroup(['district'])).toBe('Dados da empresa')
    expect(signupErrorGroup(['email'])).toBe('Dados pessoais')
    expect(signupErrorGroup(['planId'])).toBe('Plano')
    expect(signupErrorGroup(['acceptedTerms'])).toBe('Termos')
    expect(signupErrorGroup([])).toBe('Formulário')
  })
})

describe('tela de cadastro: estados e tipos de conta', () => {
  it('planos: a carregar, erro, vazio e prontos', () => {
    expect(plansState({ isPending: true, isError: false })).toBe('loading')
    expect(plansState({ isPending: false, isError: true })).toBe('error')
    expect(plansState({ isPending: false, isError: false, data: [] })).toBe('empty')
    expect(plansState({ isPending: false, isError: false, data: [{}] })).toBe('ready')
  })

  it('com a API real, a web só cadastra empresas (o independente é na app)', () => {
    expect(visibleOptions('http').map((o) => o.type)).toEqual(['FLEET', 'AGENCY'])
    expect(visibleOptions('mock').map((o) => o.type)).toContain('INDEPENDENT')
    expect(isCompanyType('AGENCY') && isCompanyType('FLEET')).toBe(true)
    expect(isCompanyType('INDEPENDENT')).toBe(false)
  })
})
