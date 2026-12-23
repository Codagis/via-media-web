import { ApiError } from '@/shared/api/client'
import { qk } from '@/shared/api/endpoints'
import type { PaymentIssueDetail, PaymentIssueRow } from '@/shared/api/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import ProblemPage from './index'

const detail = (over: Partial<PaymentIssueRow> = {}): PaymentIssueDetail => ({
  issue: {
    issueId: 'i1',
    kind: 'PAYOUT',
    id: 'p1',
    campaignId: 'c1',
    campaignTitle: 'Lançamento de inverno',
    title: 'Prestação 1',
    amount: 123,
    receiverName: 'Frota Teste',
    payerName: 'Agência Teste',
    me: 'PAYER',
    platformIsParty: false,
    status: 'OPEN',
    targetStatus: 'PAID',
    reason: 'NOT_RECEIVED',
    note: null,
    openedBy: 'REPORTER',
    openedByName: 'Rui Frota',
    openedAt: '2026-12-17T10:00:00Z',
    escalatedAt: null,
    escalatedByName: null,
    resolvedAt: null,
    resolvedByName: null,
    resolutionNote: null,
    lastAt: '2026-12-17T10:00:00Z',
    ...over,
  },
  messages: [{ id: 'm1', at: '2026-12-17T10:00:00Z', byName: 'Rui Frota', side: 'REPORTER', text: 'Ainda não entrou na conta.', fileId: null, event: null }],
})

const key = qk.issue('PAYOUT', 'p1')
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity } } })
const render = (qc: QueryClient, base = '/agency') =>
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: qc },
      createElement(
        MemoryRouter,
        { initialEntries: [`${base}/problems/PAYOUT/p1`] },
        createElement(Routes, null, createElement(Route, { path: `${base}/problems/:kind/:id`, element: createElement(ProblemPage, { base }) })),
      ),
    ),
  )
const renderDetail = (over: Partial<PaymentIssueRow> = {}, base?: string) => {
  const qc = newClient()
  qc.setQueryData(key, detail(over))
  return render(qc, base)
}

/** T-01.03 · tarefa 11: os estados da conversa e os critérios de aceitação. */
describe('conversa de um problema', () => {
  it('a carregar: não mostra a caixa de mensagem nem um erro', () => {
    const html = render(newClient())
    expect(html).not.toContain('aria-label="Mensagem"')
    expect(html).not.toContain('Tentar de novo')
  })

  it('erro (404 a quem não é parte): mostra «Tentar de novo», sem dados do pagamento', async () => {
    const qc = newClient()
    const error = new ApiError({ type: 'about:blank', title: 'Não encontrado', status: 404, detail: 'Problema não encontrado.' })
    await qc.prefetchQuery({ queryKey: key, queryFn: () => Promise.reject(error) })
    const html = render(qc)
    expect(html).toContain('Tentar de novo')
    expect(html).not.toContain('Lançamento de inverno')
  })

  it('critério 1: a outra parte lê a mensagem e tem onde responder', () => {
    const html = renderDetail()
    expect(html).toContain('Ainda não entrou na conta.')
    expect(html).toContain('aria-label="Mensagem"')
    expect(html).toContain('Pedir ajuda à Via Media')
  })

  it('critério 2: depois do pedido de ajuda fica com a Via Media e não se pede outra vez', () => {
    const html = renderDetail({ status: 'ESCALATED', escalatedAt: '2026-12-18T10:00:00Z', escalatedByName: 'Rui Frota' })
    expect(html).toContain('Com a Via Media')
    expect(html).toContain('Rui Frota pediu ajuda à Via Media')
    expect(html).not.toContain('Não se resolve?')
  })

  it('critério 2: a Via Media abre o problema escalado e pode decidir', () => {
    const html = renderDetail({ me: 'PLATFORM', status: 'ESCALATED', escalatedAt: '2026-12-18T10:00:00Z' }, '/admin')
    expect(html).toContain('Decisão da Via Media')
    expect(html).toContain('Marcar como resolvido')
  })

  it('resolvido: mostra a nota e fecha a caixa de mensagem', () => {
    const html = renderDetail({ status: 'RESOLVED', resolvedAt: '2026-12-19T10:00:00Z', resolvedByName: 'Ana', resolutionNote: 'Pago por transferência.' })
    expect(html).toContain('Pago por transferência.')
    expect(html).not.toContain('aria-label="Mensagem"')
  })
})
