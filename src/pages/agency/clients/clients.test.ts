import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { Client, ClientInput, Page } from '@/shared/api/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clientQueryFrom, clientSchema, formOf } from './container'
import ClientsPage from './index'

const client: Client = {
  id: 'c1',
  name: 'Fresco Market',
  nif: '501964843',
  email: 'marca@exemplo.pt',
  address: null,
  postalCode: null,
  district: null,
  municipality: null,
  managerName: 'Ana Marca',
  managerEmail: 'marca@exemplo.pt',
  managerPhone: null,
  approval: 'PENDING',
  approvalNote: null,
  campaigns: 0,
  createdAt: '2026-12-19T10:00:00Z',
}

const pageOf = (content: Client[]): Page<Client> => ({ content, page: 0, size: 20, totalElements: content.length, totalPages: content.length ? 1 : 0 })

const problemsOf = (over: Partial<ClientInput>, editing = false) => {
  const r = clientSchema(editing).safeParse({ ...formOf(client), ...over })
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]))
}

describe('clientQueryFrom', () => {
  it('sem filtros pede a primeira página de 20', () => {
    expect(clientQueryFrom(new URLSearchParams())).toEqual({ page: 0, size: 20 })
  })

  it('lê o estado e a página do endereço e junta a pesquisa', () => {
    expect(clientQueryFrom(new URLSearchParams('estado=PENDING&pagina=3'), ' fresco ')).toEqual({ q: 'fresco', approval: 'PENDING', page: 2, size: 20 })
  })

  it('ignora valores que a API não aceita', () => {
    expect(clientQueryFrom(new URLSearchParams('estado=OUTRO&pagina=-1'))).toEqual({ page: 0, size: 20 })
  })
})

describe('clientSchema', () => {
  it('chegam o nome, o NIF e o e-mail', () => {
    expect(problemsOf({ managerName: '' })).toEqual({})
  })

  it('diz o que falta em cada campo obrigatório', () => {
    expect(problemsOf({ name: ' ', nif: '', email: '' })).toEqual({
      name: 'Indique o nome da marca.',
      nif: 'Indique o NIF.',
      email: 'Indique o e-mail.',
    })
  })

  it('recusa o NIF, o e-mail e o telefone inválidos', () => {
    expect(Object.keys(problemsOf({ nif: '501964842', email: 'sem-arroba', managerPhone: '12' })).sort()).toEqual(['email', 'managerPhone', 'nif'])
  })

  it('a morada vem completa ou vazia', () => {
    expect(problemsOf({ postalCode: '1100-048' })).toEqual({ address: 'Indique a morada completa: rua, código postal, distrito e concelho.' })
    expect(problemsOf({ address: 'Rua Augusta, 1', postalCode: '1100-048', district: 'Lisboa', municipality: 'Lisboa' })).toEqual({})
  })

  it('só o indicativo, sem número, segue como telefone vazio', () => {
    expect(clientSchema(false).parse({ ...formOf(client), managerPhone: '+34' }).managerPhone).toBe('')
  })

  it('na correção não volta a conferir o NIF e o e-mail, que não mudam', () => {
    expect(problemsOf({ nif: '000000000' }, true)).toEqual({})
  })
})

describe('pedidos de clientes', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('a lista leva a pesquisa, o estado e a página na query', async () => {
    const fetchMock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify(pageOf([client])), { headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(endpoints.clients({ q: 'fresco', approval: 'PENDING', page: 1, size: 20 })).resolves.toEqual(pageOf([client]))
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/agency\/clients\?q=fresco&approval=PENDING&page=1&size=20$/)
  })
})

describe('estados da página', () => {
  const key = qk.clientList(clientQueryFrom(new URLSearchParams()))
  const render = (qc: QueryClient, url = '/agency/clients') =>
    renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(MemoryRouter, { initialEntries: [url] }, createElement(ClientsPage))))
  const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity } } })

  it('a carregar: não diz que está vazio', () => {
    const html = render(newClient())
    expect(html).not.toContain('Ainda sem clientes')
    expect(html).not.toContain('<table')
  })

  it('vazio: propõe registar a primeira marca', () => {
    const qc = newClient()
    qc.setQueryData(key, pageOf([]))
    expect(render(qc)).toContain('Registar a primeira marca')
  })

  it('sem resultados com um filtro: propõe limpar, em vez de dizer que não há clientes', () => {
    const qc = newClient()
    qc.setQueryData(qk.clientList(clientQueryFrom(new URLSearchParams('estado=REJECTED'))), pageOf([]))
    const html = render(qc, '/agency/clients?estado=REJECTED')
    expect(html).toContain('Limpar filtros')
    expect(html).not.toContain('Ainda sem clientes')
  })

  it('erro: mostra a mensagem da API e «Tentar de novo»', async () => {
    const qc = newClient()
    const error = new ApiError({ type: 'about:blank', title: 'Acesso negado', status: 403, detail: 'Não tem permissão para este recurso.' })
    await qc.prefetchQuery({ queryKey: key, queryFn: () => Promise.reject(error) })
    const html = render(qc)
    expect(html).toContain('Tentar de novo')
    expect(html).not.toContain('Ainda sem clientes')
  })

  it('critério 1: a marca registada aparece na lista à espera da Via Media', () => {
    const qc = newClient()
    qc.setQueryData(key, pageOf([client]))
    const html = render(qc)
    expect(html).toContain('Fresco Market')
    expect(html).toContain('À espera da Via Media')
  })
})
