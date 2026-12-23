import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AgencyInstaller, InstallerInvite } from '@/shared/api/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { inviteSchema, type InviteForm } from './container'
import InstallersPage, { InviteCreated } from './index'

const installer: AgencyInstaller = {
  id: 'i1',
  name: 'Vinil Norte',
  nif: '500000034',
  email: 'vinil@exemplo.pt',
  managerName: 'Rui Vinil',
  managerPhone: '912345678',
  approval: 'APPROVED',
  users: ['Rui Vinil'],
}

const invite: InstallerInvite = {
  id: 'c1',
  companyName: 'Vinil Sul',
  nif: '501964843',
  name: 'Ana Sul',
  email: 'sul@exemplo.pt',
  phone: '912345678',
  expiresAt: '2026-12-30T10:00:00Z',
  createdByName: 'Pessoa Teste',
  createdAt: '2026-12-23T10:00:00Z',
}

const form: InviteForm = { nif: '501964843', companyName: 'Vinil Sul', name: 'Ana Sul', email: 'sul@exemplo.pt', phone: '912345678' }

const problemsOf = (over: Partial<InviteForm>) => {
  const r = inviteSchema.safeParse({ ...form, ...over })
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]))
}

describe('inviteSchema', () => {
  it('aceita um convite completo', () => {
    expect(problemsOf({})).toEqual({})
  })

  it('diz o que falta em cada campo', () => {
    expect(problemsOf({ nif: '', companyName: ' ', name: '', email: '', phone: '+351' })).toEqual({
      nif: 'Indique o NIF.',
      companyName: 'Indique o nome da empresa instaladora.',
      name: 'Indique o nome da pessoa a convidar.',
      email: 'Indique um e-mail válido.',
      phone: 'Indique o telefone.',
    })
  })
})

describe('pedidos de instaladores', () => {
  afterEach(() => vi.unstubAllGlobals())

  const stub = (status: number, body?: unknown) => {
    const fetchMock = vi.fn(
      async (..._args: unknown[]) =>
        new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('NIF sem instalador (404): devolve null, para se criar o convite', async () => {
    stub(404, { title: 'Não encontrado', status: 404 })
    await expect(endpoints.lookupInstaller('501964843')).resolves.toBeNull()
  })

  it('os outros erros da pesquisa não passam por «não existe»', async () => {
    stub(422, { title: 'Regra de negócio', status: 422 })
    await expect(endpoints.lookupInstaller('501964842')).rejects.toBeInstanceOf(ApiError)
  })

  it('critério 1: para ligar um instalador que já existe basta o NIF', async () => {
    const fetchMock = stub(201, { linked: installer, invite: null, activationPath: null })
    await endpoints.addInstaller({ nif: installer.nif })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(/\/agency\/installers$/)
    expect(JSON.parse(String(init.body))).toEqual({ nif: installer.nif })
  })

  it('remove a ligação pelo id do instalador', async () => {
    const fetchMock = stub(204)
    await endpoints.removeInstaller('i1')
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(/\/agency\/installers\/i1$/)
    expect(init.method).toBe('DELETE')
  })
})

describe('estados da página', () => {
  const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity } } })
  const render = (qc: QueryClient, search = '') =>
    renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client: qc },
        createElement(MemoryRouter, { initialEntries: [`/agency/installers${search}`] }, createElement(InstallersPage)),
      ),
    )
  const withData = (linked: AgencyInstaller[], invites: InstallerInvite[], search?: string) => {
    const qc = newClient()
    qc.setQueryData(qk.installers, { linked, invites })
    return render(qc, search)
  }

  it('a carregar: não diz que está vazio', () => {
    const html = render(newClient())
    expect(html).not.toContain('Ainda sem instaladores')
    expect(html).not.toContain('Tentar de novo')
  })

  it('vazio: diz como adicionar o primeiro', () => {
    expect(withData([], [])).toContain('Ainda sem instaladores')
  })

  it('erro: mostra «Tentar de novo» e não diz que está vazio', async () => {
    const qc = newClient()
    await qc.prefetchQuery({ queryKey: qk.installers, queryFn: () => Promise.reject(new ApiError({ type: 'about:blank', title: 'Erro', status: 503 })) })
    const html = render(qc)
    expect(html).toContain('Tentar de novo')
    expect(html).not.toContain('Ainda sem instaladores')
  })

  it('mostra os ligados, com «Remover», e os convites por ativar', () => {
    const html = withData([installer], [invite])
    expect(html).toContain('aria-label="Remover Vinil Norte"')
    expect(html).toContain('Vinil Sul')
  })

  it('o filtro do endereço esconde os outros e, sem nenhum, propõe limpar', () => {
    expect(withData([installer], [invite], '?estado=por-ativar')).not.toContain('Vinil Norte')
    expect(withData([installer], [], '?estado=por-ativar')).toContain('Limpar filtros')
  })

  it('o convite criado mostra o link completo e avisa que só aparece desta vez', () => {
    const link = 'http://localhost/ativar/abc'
    const html = renderToStaticMarkup(createElement(InviteCreated, { created: { invite, link }, onCopy: () => {}, onClose: () => {} }))
    expect(html).toContain(link)
    expect(html).toContain('Só aparece desta vez')
  })
})
