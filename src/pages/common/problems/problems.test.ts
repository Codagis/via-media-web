import { ApiError } from '@/shared/api/client'
import { qk } from '@/shared/api/endpoints'
import type { Page, PaymentIssueRow } from '@/shared/api/types'
import { issueQueryFromParams } from '@/shared/lib/paymentIssues'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import ProblemsPage from './index'

const row = {
  kind: 'PAYOUT',
  id: 'p1',
  campaignTitle: 'Lançamento de inverno',
  title: 'Prestação 1',
  amount: 123,
  receiverName: 'Frota Teste',
  payerName: 'Agência Teste',
  me: 'PAYER',
  status: 'OPEN',
  reason: 'NOT_RECEIVED',
  note: null,
  lastAt: '2026-12-17T10:00:00Z',
} as PaymentIssueRow

const pageOf = (content: PaymentIssueRow[]): Page<PaymentIssueRow> => ({
  content,
  page: 0,
  size: 20,
  totalElements: content.length,
  totalPages: content.length ? 1 : 0,
})

const keyOf = (search = '') => qk.issueList(issueQueryFromParams(new URLSearchParams(search)))
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity } } })
const render = (qc: QueryClient, search = '') =>
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: qc },
      createElement(MemoryRouter, { initialEntries: [`/agency/problems?${search}`] }, createElement(ProblemsPage, { base: '/agency' })),
    ),
  )

/** T-01.03 · tarefa 11: os estados da lista de Problemas. */
describe('lista de problemas', () => {
  it('a carregar: não diz que está vazia', () => {
    const html = render(newClient())
    expect(html).not.toContain('Sem problemas')
    expect(html).not.toContain('Tentar de novo')
  })

  it('vazia: diz que não há problemas', () => {
    const qc = newClient()
    qc.setQueryData(keyOf(), pageOf([]))
    expect(render(qc)).toContain('Sem problemas')
  })

  it('sem resultados com um filtro: propõe limpar os filtros', () => {
    const qc = newClient()
    qc.setQueryData(keyOf('estado=resolvidos'), pageOf([]))
    const html = render(qc, 'estado=resolvidos')
    expect(html).toContain('Limpar filtros')
    expect(html).not.toContain('Sem problemas')
  })

  it('erro: mostra «Tentar de novo»', async () => {
    const qc = newClient()
    const error = new ApiError({ type: 'about:blank', title: 'Erro', status: 503 })
    await qc.prefetchQuery({ queryKey: keyOf(), queryFn: () => Promise.reject(error) })
    expect(render(qc)).toContain('Tentar de novo')
  })

  it('critério 1: a outra parte vê o problema aberto e chega à conversa', () => {
    const qc = newClient()
    qc.setQueryData(keyOf(), pageOf([row]))
    const html = render(qc)
    expect(html).toContain('Lançamento de inverno')
    expect(html).toContain('À espera de resposta')
    expect(html).toContain('href="/agency/problems/PAYOUT/p1"')
  })
})
