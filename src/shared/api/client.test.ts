import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, pagedPath } from './client'
import { errorMessage } from './errors'

const problem = (p: Partial<ApiError['problem']>) => new ApiError({ type: 'about:blank', title: 'Erro', status: 400, ...p })

describe('pagedPath', () => {
  it('usa a página 0 e 20 por página quando não se indica nada', () => {
    expect(pagedPath('/admin/users')).toBe('/admin/users?page=0&size=20')
  })

  it('mantém os filtros preenchidos e deixa de fora os vazios', () => {
    expect(pagedPath('/admin/users', { status: 'ACTIVE', text: '', role: undefined, organizationId: null, page: 2, size: 50 })).toBe(
      '/admin/users?status=ACTIVE&page=2&size=50',
    )
  })

  it('limita o tamanho da página ao que a API aceita (1 a 100)', () => {
    expect(pagedPath('/x', { size: 500 })).toBe('/x?page=0&size=100')
    expect(pagedPath('/x', { size: 0, page: -3 })).toBe('/x?page=0&size=1')
  })

  it('acrescenta ao caminho que já tem parâmetros', () => {
    expect(pagedPath('/x?tipo=a')).toBe('/x?tipo=a&page=0&size=20')
  })
})

describe('Idempotency-Key', () => {
  afterEach(() => vi.unstubAllGlobals())

  const headersOf = async (call: () => Promise<unknown>) => {
    const fetchMock = vi.fn(async (..._args: unknown[]) => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    await call()
    return (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>
  }

  it('é gerada automaticamente nas operações marcadas', async () => {
    const first = await headersOf(() => api.post('/finance/batches', {}, { idempotent: true }))
    const second = await headersOf(() => api.post('/finance/batches', {}, { idempotent: true }))
    expect(first['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/)
    expect(second['Idempotency-Key']).not.toBe(first['Idempotency-Key'])
  })

  it('não é enviada nas operações não marcadas e respeita a chave escolhida', async () => {
    expect((await headersOf(() => api.post('/incidents', {})))['Idempotency-Key']).toBeUndefined()
    expect((await headersOf(() => api.post('/x', {}, { idempotencyKey: 'rcv-1' })))['Idempotency-Key']).toBe('rcv-1')
  })
})

describe('erros', () => {
  it('lê os erros de campo de "fields", como a API os envia', () => {
    expect(problem({ code: 'invalid_request', fields: { email: 'Indique um e-mail válido.' } }).fieldErrors).toEqual({ email: 'Indique um e-mail válido.' })
    expect(problem({}).fieldErrors).toEqual({})
  })

  it('usa o título do mapa e o texto concreto da API', () => {
    expect(errorMessage(problem({ status: 422, code: 'domain_rule_violation', detail: 'Não pode alterar o estado da sua própria conta.' }))).toEqual({
      title: 'Não foi possível concluir',
      detail: 'Não pode alterar o estado da sua própria conta.',
    })
  })

  it('completa o texto pelo mapa quando a API não o manda', () => {
    expect(errorMessage(problem({ status: 500, code: 'internal_error', title: 'Internal Server Error' })).title).toBe('Erro no servidor')
  })

  it('sem código, escolhe a mensagem pelo estado HTTP (ex.: resposta de um proxy)', () => {
    expect(errorMessage(problem({ status: 502, title: 'Bad Gateway' })).title).toBe('Serviço indisponível')
    expect(errorMessage(problem({ status: 418, title: "I'm a teapot" })).title).toBe('Erro')
  })

  it('mantém o texto de um código próprio que não está no mapa', () => {
    expect(errorMessage(problem({ status: 409, code: 'NO_SLOTS_AVAILABLE', title: 'Sem vagas', detail: 'Já não há vagas.' }))).toEqual({
      title: 'Sem vagas',
      detail: 'Já não há vagas.',
    })
  })
})
