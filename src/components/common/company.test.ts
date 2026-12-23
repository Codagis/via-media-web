import { CompanyDocumentsCard, CompanyDataCard, CompanyIbanCard } from './company'
import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AccountDocument, Company, CompanyDataInput, CurrentUser } from '@/shared/api/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canSendDocument, companyForm, companySchema, currentDocument, ibanSchema } from '@/shared/lib/company'

const company: Company = {
  id: 'o1',
  type: 'FLEET',
  name: 'Frota Exemplo, Lda.',
  taxNumber: '509999990',
  email: 'geral@frota.pt',
  address: 'Rua das Flores, 10',
  postalCode: '1000-100',
  district: 'Lisboa',
  municipality: 'Lisboa',
  managerName: 'Ana Gestora',
  managerEmail: 'ana@frota.pt',
  managerPhone: '+351912345678',
  approval: 'APPROVED',
  approvalNote: null,
  iban: 'PT•••• 0154',
  createdAt: '2026-12-14T10:00:00Z',
  ibanRequest: null,
}

const request = { id: 'r1', iban: 'PT•••• 7891', status: 'PENDING' as const, note: null, proofSent: true, requestedAt: '2026-12-20T10:00:00Z' }

const document = (over: Partial<AccountDocument> = {}): AccountDocument => ({
  id: 'd1',
  kind: 'COMPANY_CERTIFICATE',
  ownerType: 'ORGANIZATION',
  ownerId: 'o1',
  status: 'APPROVED',
  reviewNote: null,
  frontFileId: 'f1',
  frontFileName: 'certidao.pdf',
  backFileId: null,
  backFileName: null,
  submittedAt: '2026-12-14T10:10:00Z',
  ...over,
})

const messages = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) => {
  const out: Record<string, string> = {}
  for (const i of r.error?.issues ?? []) out[String(i.path[0])] ??= i.message
  return out
}

describe('dados da empresa', () => {
  const check = (over: Partial<CompanyDataInput>) => messages(companySchema.safeParse({ ...companyForm(company), ...over }))

  it('aceita os dados tal como vêm da API', () => {
    expect(check({})).toEqual({})
  })

  it('diz o que falta em cada campo, com as mensagens da API', () => {
    const empty = Object.fromEntries(Object.keys(companySchema.shape).map((k) => [k, ''])) as unknown as CompanyDataInput
    expect(check(empty)).toEqual({
      name: 'Indique o nome da empresa.',
      email: 'Indique o e-mail da empresa.',
      address: 'Indique a morada.',
      postalCode: 'Indique o código postal.',
      district: 'Indique o distrito.',
      municipality: 'Indique o concelho.',
      managerName: 'Indique o nome do responsável.',
      managerEmail: 'Indique o e-mail do responsável.',
      managerPhone: 'Indique o telefone.',
    })
    expect(check({ email: 'x', postalCode: '1000' })).toEqual({ email: 'E-mail inválido.', postalCode: 'Use o formato 1234-567.' })
  })

  it('uma conta sem morada nem responsável abre com os campos vazios', () => {
    expect(companyForm({ ...company, address: null, district: null, managerPhone: null })).toMatchObject({ address: '', district: '', managerPhone: '' })
  })
})

describe('IBAN', () => {
  const check = (iban: string, proof = 'comprovativo.pdf') => messages(ibanSchema.safeParse({ iban, proof }))

  it('critério 1: recusa na hora o dígito de controlo errado', () => {
    expect(check('PT50 0002 0123 12345678901 54')).toEqual({})
    expect(check('PT50 0002 0123 12345678901 55')).toEqual({ iban: 'IBAN inválido: confira as letras e os algarismos.' })
  })

  it('pede o IBAN e o comprovativo', () => {
    expect(check('', '')).toEqual({ iban: 'Indique o IBAN.', proof: 'Anexe o comprovativo bancário.' })
  })
})

describe('documentos', () => {
  it('mostra o último envio de cada tipo', () => {
    const old = document({ id: 'velho', status: 'REJECTED', submittedAt: '2026-12-01T10:00:00Z' })
    expect(currentDocument([old, document()], 'o1', 'COMPANY_CERTIFICATE')?.id).toBe('d1')
    expect(currentDocument([document()], 'o1', 'MANAGER_ID')).toBeUndefined()
  })

  it('só deixa enviar quando não há nenhum por validar', () => {
    expect(canSendDocument(undefined)).toBe(true)
    for (const status of ['REJECTED', 'APPROVED'] as const) expect(canSendDocument(document({ status }))).toBe(true)
    for (const status of ['UPLOADED', 'VERIFYING', 'MANUAL_REVIEW'] as const) expect(canSendDocument(document({ status }))).toBe(false)
  })
})

describe('pedidos', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('envia os dados num corpo plano e o IBAN com o id do comprovativo', async () => {
    const fetchMock = vi.fn(async (..._args: unknown[]) => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    await endpoints.updateCompany(companyForm(company))
    await endpoints.requestCompanyIban('PT50000201231234567890154', 'ficheiro-1')
    const [put, post] = fetchMock.mock.calls as [string, RequestInit][]
    expect(put[0]).toMatch(/\/organizations\/current\/company$/)
    expect(JSON.parse(String(put[1].body))).toEqual(companyForm(company))
    expect(post[0]).toMatch(/\/organizations\/current\/iban-requests$/)
    expect(JSON.parse(String(post[1].body))).toEqual({ iban: 'PT50000201231234567890154', proofFileId: 'ficheiro-1' })
  })
})

describe('estados dos cartões', () => {
  const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity } } })
  const render = (qc: QueryClient, card: ComponentType) =>
    renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(MemoryRouter, null, createElement(card))))
  const failure = () => Promise.reject(new ApiError({ type: 'about:blank', title: 'Erro', status: 503 }))
  const withCompany = (over: Partial<Company>) => {
    const qc = newClient()
    qc.setQueryData(qk.company, { ...company, ...over })
    return qc
  }
  const withDocs = (docs?: AccountDocument[]) => {
    const qc = newClient()
    qc.setQueryData(qk.me, { id: 'u1', orgId: 'o1', roles: ['FLEET_MANAGER'] } as unknown as CurrentUser)
    if (docs) qc.setQueryData(qk.documents('o1'), docs)
    return qc
  }

  it('a carregar: ainda não há formulário nem documentos «em falta»', () => {
    expect(render(newClient(), CompanyDataCard)).not.toContain('Guardar dados')
    expect(render(withDocs(), CompanyDocumentsCard)).not.toContain('Em falta')
  })

  it('erro: os dados e os documentos mostram «Tentar de novo»', async () => {
    const data = newClient()
    await data.prefetchQuery({ queryKey: qk.company, queryFn: failure })
    expect(render(data, CompanyDataCard)).toContain('Tentar de novo')
    const docs = withDocs()
    await docs.prefetchQuery({ queryKey: qk.documents('o1'), queryFn: failure })
    expect(render(docs, CompanyDocumentsCard)).toContain('Tentar de novo')
  })

  it('sem documentos: cada um aparece em falta', () => {
    expect(render(withDocs([]), CompanyDocumentsCard).match(/Em falta/g)).toHaveLength(2)
  })

  it('critério 2: com um pedido por validar, mostra o IBAN antigo como o que conta e não deixa pedir outro', () => {
    const html = render(withCompany({ ibanRequest: request }), CompanyIbanCard)
    expect(html).toContain('PT•••• 0154')
    expect(html).toContain('os pagamentos seguem para o IBAN validado')
    expect(html).not.toContain('Alterar')
    expect(render(withCompany({ iban: null, ibanRequest: request }), CompanyIbanCard)).toContain('os pagamentos ficam retidos')
  })

  it('IBAN recusado: mostra o motivo e deixa enviar de novo', () => {
    const html = render(withCompany({ ibanRequest: { ...request, status: 'REJECTED', note: 'O titular não é a empresa.' } }), CompanyIbanCard)
    expect(html).toContain('O titular não é a empresa.')
    expect(html).toContain('Alterar')
  })

  it('critério 3: documento recusado mostra o motivo e «Reenviar»', () => {
    const html = render(withDocs([document({ status: 'REJECTED', reviewNote: 'A certidão está caducada.' })]), CompanyDocumentsCard)
    expect(html).toContain('A certidão está caducada.')
    expect(html).toContain('aria-label="Reenviar Certidão permanente"')
  })

  it('documento por validar: não oferece novo envio', () => {
    expect(render(withDocs([document({ status: 'MANUAL_REVIEW' })]), CompanyDocumentsCard)).not.toContain('Substituir')
  })
})
