import type { AccountActivationInput } from '@/shared/api/types'
import { describe, expect, it } from 'vitest'
import { accountActivationRequest, fleetDriverInviteRequest } from './invitation'

const company: AccountActivationInput = {
  name: ' Maria Santos ',
  phone: '912345678',
  companyEmail: ' geral@agencia-exemplo.pt ',
  address: 'Rua do Exemplo 1',
  postalCode: '1000-100',
  district: 'Lisboa',
  municipality: 'Lisboa',
}

describe('convite da frota (T-00.04): pedido igual ao contrato da API', () => {
  it('sem carro próprio, não envia o IBAN', () => {
    expect(fleetDriverInviteRequest({ name: ' João Silva ', email: 'joao@exemplo.pt ', phone: '912345678', ownCar: false, iban: 'PT50 0002' })).toEqual({
      name: 'João Silva',
      email: 'joao@exemplo.pt',
      phone: '912345678',
      ownCar: false,
    })
  })

  it('com carro próprio, envia o IBAN e nunca NIF, senha ou comprovativo', () => {
    const body = fleetDriverInviteRequest({
      name: 'João',
      email: 'joao@exemplo.pt',
      phone: '912345678',
      ownCar: true,
      iban: ' PT50 0002 0123 1234 5678 9015 4 ',
    })
    expect(body).toEqual({ name: 'João', email: 'joao@exemplo.pt', phone: '912345678', ownCar: true, iban: 'PT50 0002 0123 1234 5678 9015 4' })
  })
})

describe('ativação de conta (T-00.04): pedido igual ao contrato da API', () => {
  it('empresa: envia os dados da empresa com distrito e concelho, sem senha', () => {
    expect(accountActivationRequest('AGENCY', company)).toEqual({
      name: 'Maria Santos',
      phone: '912345678',
      companyEmail: 'geral@agencia-exemplo.pt',
      address: 'Rua do Exemplo 1',
      postalCode: '1000-100',
      district: 'Lisboa',
      municipality: 'Lisboa',
    })
  })

  it('equipa da Via Media: só o nome e o telefone', () => {
    expect(accountActivationRequest('TEAM', company)).toEqual({ name: 'Maria Santos', phone: '912345678' })
  })
})
