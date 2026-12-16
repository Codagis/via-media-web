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
})
