import { toCurrentUser, type MeResponse } from '@/shared/api/endpoints'
import type { MfaStatus, NotificationPreference, Role } from '@/shared/api/types'
import { describe, expect, it } from 'vitest'
import { accessLevels, canCloseAccount, canSwitchOffMfa, contactProblems, isMfaMandatory, mfaState, phoneLabel, preferencesWith } from './profile'

const mfa = (over: Partial<MfaStatus> = {}): MfaStatus => ({
  enabled: true,
  required: false,
  configured: true,
  pendingSetup: false,
  verifiedInCurrentSession: true,
  changedAt: null,
  ...over,
})

const pref = (code: NotificationPreference['code'], enabled: boolean, optional = true): NotificationPreference => ({
  code,
  label: code,
  description: '',
  optional,
  enabled,
})

const roles = (...r: Role[]) => ({ roles: r })

/** T-01.01 · critério 1: um telefone inválido é recusado com o erro no campo, com as regras da API. */
describe('contactProblems', () => {
  it('aceita o nome e o telefone com indicativo e 9 a 12 algarismos', () => {
    expect(contactProblems({ name: 'Ana Silva', phone: '+351 912345678' })).toEqual({})
    expect(contactProblems({ name: 'Ana Silva', phone: '+44 712345678901' })).toEqual({})
  })

  it('recusa o telefone curto, longo ou a começar por 0, no campo phone', () => {
    expect(contactProblems({ name: 'Ana Silva', phone: '+351 91234' }).phone).toMatch(/9 e 12 algarismos/)
    expect(contactProblems({ name: 'Ana Silva', phone: '+351 0912345678' }).phone).toMatch(/não pode começar por 0/)
    expect(contactProblems({ name: 'Ana Silva', phone: '' }).phone).toBe('Indique o telefone.')
  })

  it('recusa o nome vazio ou com mais de 150 caracteres', () => {
    expect(contactProblems({ name: '  ', phone: '+351 912345678' }).name).toBe('Indique o nome.')
    expect(contactProblems({ name: 'a'.repeat(151), phone: '+351 912345678' }).name).toBe('O nome tem no máximo 150 caracteres.')
    expect(contactProblems({ name: 'a'.repeat(150), phone: '+351 912345678' })).toEqual({})
  })
})

/** T-01.01 · critério 3: a equipa da Via Media não vê a opção de desligar o segundo fator. */
describe('segundo fator', () => {
  const fleet = { roles: ['FLEET_MANAGER'] as Role[] }
  const staff = { roles: ['PLATFORM_ADMIN'] as Role[] }

  it('só mostra «Desligar» a quem o tem ligado e não é da equipa da Via Media', () => {
    expect(canSwitchOffMfa(fleet, mfa({ required: true }))).toBe(true)
    expect(canSwitchOffMfa(staff, mfa({ required: true }))).toBe(false)
    expect(canSwitchOffMfa(fleet, mfa({ enabled: false }))).toBe(false)
  })

  it('só é obrigatório para a equipa da Via Media', () => {
    expect(isMfaMandatory(staff)).toBe(true)
    expect(isMfaMandatory(fleet)).toBe(false)
  })

  it('distingue ligado, à espera de configurar e desligado', () => {
    expect(mfaState(mfa())).toBe('ON')
    expect(mfaState(mfa({ pendingSetup: true, configured: false }))).toBe('SETUP')
    expect(mfaState(mfa({ enabled: false }))).toBe('OFF')
  })
})

describe('preferencesWith', () => {
  it('envia sempre os dois avisos que se desligam, mudando só o escolhido', () => {
    const list = [pref('NEW_CAMPAIGNS', true), pref('MARKETING', false), pref('PAYMENTS', true, false)]
    expect(preferencesWith(list, 'NEW_CAMPAIGNS', false)).toEqual({ newCampaigns: false, marketing: false })
    expect(preferencesWith(list, 'MARKETING', true)).toEqual({ newCampaigns: true, marketing: true })
  })
})

describe('encerrar a conta', () => {
  it('não aparece à equipa da Via Media (a API responde 422)', () => {
    expect(canCloseAccount(roles('PLATFORM_OPS'))).toBe(false)
    expect(canCloseAccount(roles('AGENCY_ADMIN'))).toBe(true)
    expect(canCloseAccount(roles('INDEPENDENT_DRIVER'))).toBe(true)
  })
})

describe('apresentação', () => {
  it('separa o indicativo do número e não repete os níveis de acesso', () => {
    expect(phoneLabel('+351912345678')).toBe('+351 912345678')
    expect(phoneLabel(null)).toBeNull()
    expect(accessLevels(roles('AGENCY_ADMIN', 'AGENCY_USER'))).toBe('Agência')
  })

  it('o telefone do GET /api/v1/me passa para a pessoa da sessão', () => {
    const me = { id: 'u1', name: 'Ana', email: 'ana@exemplo.pt', phone: '+351912345678', roles: ['AGENCY_ADMIN'] } as MeResponse
    expect(toCurrentUser(me).phone).toBe('+351912345678')
  })
})
