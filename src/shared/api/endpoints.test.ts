import { afterEach, describe, expect, it, vi } from 'vitest'
import { endpoints } from './endpoints'

describe('problemas com pagamentos', () => {
  afterEach(() => vi.unstubAllGlobals())

  const stubPage = (totalElements: number) => {
    const body = { content: [], page: 0, size: 1, totalElements, totalPages: totalElements }
    const fetchMock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('o contador do menu pede só os por resolver, uma página de 1, e lê o total da página', async () => {
    const fetchMock = stubPage(7)
    await expect(endpoints.openPaymentIssuesCount()).resolves.toBe(7)
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/payment-issues\?resolved=false&page=0&size=1$/)
  })

  it('a lista pede a página maior que a API aceita e os filtros indicados', async () => {
    const fetchMock = stubPage(0)
    await endpoints.paymentIssues({ kind: 'PAYOUT' })
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/payment-issues\?kind=PAYOUT&page=0&size=100$/)
  })

  it('a lista da tela pede os filtros e a página do endereço, com 20 por página', async () => {
    const fetchMock = stubPage(0)
    await endpoints.paymentIssues({ resolved: false, kind: 'REPASSE', page: 2, size: 20 })
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/payment-issues\?resolved=false&kind=REPASSE&page=2&size=20$/)
  })

  it('a mensagem envia o texto e o id do ficheiro (RNF-08), sem o nome do anexo', async () => {
    const detail = { issue: { kind: 'PAYOUT', id: 'p1' }, messages: [] }
    const fetchMock = vi.fn(
      async (..._args: unknown[]) => new Response(JSON.stringify(detail), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(endpoints.sendIssueMessage('PAYOUT', 'p1', { text: 'Segue o extrato', fileId: 'f1' })).resolves.toEqual(detail)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(/\/payment-issues\/PAYOUT\/p1\/messages$/)
    expect(JSON.parse(String(init.body))).toEqual({ text: 'Segue o extrato', fileId: 'f1' })
  })
})

describe('lista de campanhas da agência', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lê a página da API, pedindo a maior que ela aceita', async () => {
    const body = { content: [{ id: 'c1', title: 'Primavera' }], page: 0, size: 100, totalElements: 1, totalPages: 1 }
    const fetchMock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const page = await endpoints.agencyCampaigns()
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/campaigns\?page=0&size=100$/)
    expect(page.content.map((c) => c.id)).toEqual(['c1'])
  })
})
