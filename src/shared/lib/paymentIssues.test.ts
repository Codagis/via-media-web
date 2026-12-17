import type { PaymentIssueRow } from '@/shared/api/types'
import { describe, expect, it } from 'vitest'
import { issueActions, issueParamsWith, issueQueryFromParams, messageProblem, noteProblem, paymentLinkOf, reportProblem } from './paymentIssues'

const row = (over: Partial<PaymentIssueRow> = {}) =>
  ({
    kind: 'PAYOUT',
    me: 'REPORTER',
    status: 'OPEN',
    reason: 'NOT_RECEIVED',
    targetStatus: 'PAID',
    platformIsParty: false,
    escalatedAt: null,
    campaignId: 'c1',
    ...over,
  }) as PaymentIssueRow

/** T-01.03 · tarefa 10: a lista lê da API os filtros e a página guardados no endereço. */
describe('issueQueryFromParams', () => {
  it('sem filtros pede a primeira página de 20', () => {
    expect(issueQueryFromParams(new URLSearchParams())).toEqual({ page: 0, size: 20 })
  })

  it('lê os por resolver, o tipo e a página (contada a partir de 1 no endereço)', () => {
    expect(issueQueryFromParams(new URLSearchParams('estado=abertos&tipo=REPASSE&pagina=3'))).toEqual({
      resolved: false,
      kind: 'REPASSE',
      page: 2,
      size: 20,
    })
    expect(issueQueryFromParams(new URLSearchParams('estado=resolvidos')).resolved).toBe(true)
  })

  it('ignora valores que a API não aceita', () => {
    expect(issueQueryFromParams(new URLSearchParams('estado=talvez&tipo=OUTRO&pagina=-2'))).toEqual({ page: 0, size: 20 })
  })
})

describe('issueParamsWith', () => {
  it('mudar um filtro volta à primeira página e mantém os outros parâmetros (a aba de Casos)', () => {
    const next = issueParamsWith(new URLSearchParams('tab=p&tipo=PAYOUT&pagina=4'), { state: 'abertos' })
    expect(next.toString()).toBe('tab=p&tipo=PAYOUT&estado=abertos')
  })

  it('a página 1 não fica no endereço; as outras ficam contadas a partir de 1', () => {
    expect(issueParamsWith(new URLSearchParams(), { page: 0 }).toString()).toBe('')
    expect(issueParamsWith(new URLSearchParams('estado=abertos'), { page: 2 }).toString()).toBe('estado=abertos&pagina=3')
  })

  it('limpar tira os dois filtros', () => {
    expect(issueParamsWith(new URLSearchParams('estado=resolvidos&tipo=RECEIVABLE'), { state: '', kind: '' }).toString()).toBe('')
  })
})

describe('paymentLinkOf', () => {
  it('quem recebe vê o pagamento nos recebidos e quem paga nos pagos', () => {
    expect(paymentLinkOf('/fleet', row())).toBe('/fleet/payments/receive/c1?tab=received')
    expect(paymentLinkOf('/driver', row(), true)).toBe('/driver/payments/c1?tab=received')
    expect(paymentLinkOf('/agency', row({ me: 'PAYER' }))).toBe('/agency/payments/pay/c1?tab=paid')
  })

  it('o motorista de frota não tem Pagamentos na sua área', () => {
    expect(paymentLinkOf('/driver', row({ kind: 'REPASSE' }))).toBeNull()
  })

  it('a Via Media chamada a ajudar não tem o pagamento na sua área', () => {
    expect(paymentLinkOf('/admin', row({ me: 'PLATFORM' }))).toBeNull()
  })
})

/** T-01.03 · critérios 1 e 2 e tarefa 4: só as ações que o lado da pessoa pode fazer. */
describe('issueActions', () => {
  it('a outra parte (quem paga) responde e pode resolver ou pedir ajuda', () => {
    const a = issueActions(row({ me: 'PAYER' }))
    expect(a.canResolve).toBe(true)
    expect(a.canEscalate).toBe(true)
  })

  it('depois do pedido de ajuda já não se pede outra vez, e a Via Media decide com nota obrigatória', () => {
    const escalated = row({ status: 'ESCALATED', escalatedAt: '2026-12-15T10:00:00Z' })
    expect(issueActions(escalated).canEscalate).toBe(false)
    const platform = issueActions({ ...escalated, me: 'PLATFORM' })
    expect(platform.canResolve).toBe(true)
    expect(platform.canEscalate).toBe(false)
    expect(platform.noteRequired).toBe(true)
  })

  it('sem pedido de ajuda, a Via Media que não é parte não resolve', () => {
    expect(issueActions(row({ me: 'PLATFORM' })).canResolve).toBe(false)
  })

  it('não há pedido de ajuda quando a Via Media já é uma das partes', () => {
    expect(issueActions(row({ platformIsParty: true })).canEscalate).toBe(false)
  })

  it('resolvido, não há mais ações', () => {
    const a = issueActions(row({ status: 'RESOLVED', me: 'PAYER' }))
    expect([a.canResolve, a.canEscalate, a.canResend]).toEqual([false, false, false])
  })

  it('no recibo recusado, quem o enviou responde com o recibo corrigido e não fecha a conversa', () => {
    const a = issueActions(row({ reason: 'RECEIPT_REJECTED', targetStatus: 'REJECTED' }))
    expect(a.needsFile).toBe(true)
    expect(a.canResend).toBe(true)
    expect(a.canResolve).toBe(false)
  })
})

/** T-01.03 · tarefa 3: as mesmas regras da API, com a mensagem no campo certo. */
describe('validações', () => {
  it('a mensagem precisa de texto ou de um ficheiro, e tem até 2000 caracteres', () => {
    expect(messageProblem('  ', false)).toEqual({ text: 'Escreva a mensagem ou anexe um ficheiro.' })
    expect(messageProblem('', true)).toBeNull()
    expect(messageProblem('x'.repeat(2001), false)).toEqual({ text: 'A mensagem pode ter até 2000 caracteres.' })
    expect(messageProblem('Olá', false)).toBeNull()
  })

  it('a resposta à recusa leva sempre o recibo corrigido', () => {
    expect(messageProblem('Segue', false, true)).toEqual({ fileId: 'Anexe o recibo corrigido para responder à recusa.' })
  })

  it('a nota é obrigatória para a Via Media e tem até 1900 caracteres', () => {
    expect(noteProblem('', true)).toBe('Escreva a nota com a decisão da Via Media.')
    expect(noteProblem('')).toBeNull()
    expect(noteProblem('x'.repeat(1901))).toBe('A nota pode ter até 1900 caracteres.')
  })

  it('no motivo «outro» a descrição é obrigatória', () => {
    expect(reportProblem('OTHER', ' ')).toBe('Descreva o problema.')
    expect(reportProblem('NOT_RECEIVED', '')).toBeNull()
  })
})
