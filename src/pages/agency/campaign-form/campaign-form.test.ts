import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CampaignDetail } from '@/shared/api/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addDays, campaignSchema, districtsOf, formErrors, formOf, newForm, toInput, type FormValues } from './container'
import CampaignFormPage from './index'

const filled: FormValues = {
  ...newForm(null, null),
  advertiserOrgId: 'marca-1',
  title: 'Verão Fresco',
  zones: [
    { scope: 'DISTRICT', district: 'Lisboa', municipality: null, vehicles: 10, excluded: ['Sintra'] },
    { scope: 'MUNICIPALITY', district: 'Porto', municipality: 'Porto', vehicles: 15 },
    { scope: 'NATIONAL', district: null, municipality: null, vehicles: 5 },
  ],
  installation: { date: addDays(19), time: '10:00', location: 'Oficina Central, Lisboa' },
}

const draft: CampaignDetail = {
  id: 'c1',
  agencyOrgId: 'a1',
  agencyName: 'Agência',
  advertiserOrgId: 'marca-1',
  advertiserName: 'Fresco Market',
  title: 'Verão Fresco',
  logoFileId: null,
  logoUrl: null,
  monthlyAmount: 120,
  amountPerVehicle: 360,
  paymentPlan: { kind: 'MONTHLY', day: 10, date: null },
  paymentBy: 'VIA_MEDIA',
  startsOn: addDays(21),
  endsOn: addDays(110),
  vehiclesRequired: 30,
  vehiclesConfirmed: 0,
  zones: filled.zones,
  categories: ['STANDARD'],
  audience: 'ALL',
  applicationTypes: ['FRONT_DOORS', 'REAR_DOORS'],
  interiorItems: [],
  vinylSize: 'MEDIUM',
  minDailyKm: null,
  installation: { date: addDays(19), time: '10:00:00', location: 'Oficina Central, Lisboa' },
  removal: null,
  removalByInstaller: false,
  removalConditions: null,
  claimDays: 7,
  damagePolicy: 'DO_NOT_APPLY',
  installRules: ['Limpar a superfície.'],
  conditions: null,
  status: 'DRAFT',
  enrollmentClosed: false,
  planName: null,
  planFeePerVehicle: null,
  noShowChecks: false,
  quote: null,
  snapshot: null,
  createdAt: '2026-12-23T10:00:00Z',
  publishedAt: null,
  version: 3,
}

const problemsOf = (over: Partial<Record<keyof FormValues, unknown>>, directBrand = false) => {
  const r = campaignSchema(directBrand).safeParse({ ...filled, ...over })
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path.join('.'), i.message]))
}

describe('campaignSchema', () => {
  it('aceita o formulário completo e o valor com vírgula', () => {
    expect(problemsOf({})).toEqual({})
    expect(campaignSchema().parse({ ...filled, monthlyAmount: '70,50' }).monthlyAmount).toBe(70.5)
  })

  it('critério 2: recusa a instalação depois do início e o fim antes do início', () => {
    expect(problemsOf({ installation: { ...filled.installation, date: addDays(30) } })).toEqual({
      'installation.date': 'A instalação tem de ser até ao início da campanha.',
    })
    expect(problemsOf({ endsOn: addDays(20) })).toEqual({ endsOn: 'O fim tem de ser depois do início.' })
  })

  it('recusa datas no passado', () => {
    expect(problemsOf({ startsOn: addDays(-3), installation: { ...filled.installation, date: addDays(-4) } })).toEqual({
      startsOn: 'A campanha não pode começar no passado.',
      'installation.date': 'A instalação não pode ser no passado.',
    })
  })

  it('pede a marca à agência, mas não à marca com contrato direto', () => {
    expect(problemsOf({ advertiserOrgId: null })).toEqual({ advertiserOrgId: 'Escolha a marca entre os seus clientes.' })
    expect(problemsOf({ advertiserOrgId: null }, true)).toEqual({})
  })

  it('diz o que falta em cada campo', () => {
    expect(problemsOf({ title: ' ', zones: [], categories: [], applicationTypes: [], monthlyAmount: '' })).toEqual({
      title: 'Indique o título da campanha.',
      zones: 'Indique pelo menos uma zona.',
      categories: 'Escolha pelo menos uma categoria.',
      applicationTypes: 'Escolha pelo menos um local de aplicação.',
      monthlyAmount: 'Indique o valor por mês em cada carro.',
    })
    expect(problemsOf({ monthlyAmount: '70.555' })).toEqual({ monthlyAmount: 'Use no máximo duas casas decimais.' })
    expect(problemsOf({ applicationTypes: ['INTERIOR'] })).toEqual({ interiorItems: 'Indique o que vai no interior do veículo.' })
    expect(problemsOf({ planKind: 'SINGLE', planDate: '' })).toEqual({ planDate: 'Indique a data do pagamento.' })
  })

  it('a remoção só é conferida quando faz parte da campanha', () => {
    const removal = { date: addDays(40), time: '', location: '' }
    expect(problemsOf({ removal })).toEqual({})
    expect(problemsOf({ hasRemoval: true, removal })).toEqual({
      'removal.time': 'Indique a hora.',
      'removal.location': 'Indique a morada.',
      'removal.date': 'A remoção tem de ser no fim da campanha ou depois.',
    })
  })
})

describe('toInput e formOf', () => {
  it('critério 1: envia as zonas com os carros de cada uma, que somam 30', () => {
    const input = toInput(filled)
    expect(input.zones).toEqual(filled.zones)
    expect(input.zones.reduce((s, z) => s + z.vehicles, 0)).toBe(30)
    expect(districtsOf(input.zones)).toEqual(['Lisboa', 'Porto'])
  })

  it('envia o contrato da API, sem os campos só do formulário', () => {
    const input = toInput({ ...filled, installRules: ' Limpar.\n\n Secar. ', conditions: ' ', minDailyKm: '', interiorItems: ['Tablets'] })
    expect(input).toMatchObject({
      paymentPlan: { kind: 'MONTHLY', day: 5 },
      installRules: ['Limpar.', 'Secar.'],
      conditions: null,
      minDailyKm: null,
      interiorItems: [],
      removal: null,
      removalByInstaller: false,
      logoFileId: null,
    })
    expect(Object.keys(input)).not.toEqual(expect.arrayContaining(['planKind']))
    expect(Object.keys(input)).not.toEqual(expect.arrayContaining(['hasRemoval']))
  })

  it('o rascunho guardado volta a dar um formulário válido', () => {
    const form = formOf(draft)
    expect(form.installation.time).toBe('10:00')
    expect(campaignSchema().safeParse(form).success).toBe(true)
    expect(toInput(form)).toMatchObject({ zones: draft.zones, paymentPlan: { kind: 'MONTHLY', day: 10 }, installRules: ['Limpar a superfície.'] })
  })
})

describe('formErrors', () => {
  it('põe os erros da API no campo certo do formulário', () => {
    const fields = { installation: 'a', 'removal.location': 'b', paymentPlan: 'c', 'zones[0].vehicles': 'd', title: 'e' }
    expect(formErrors(fields, 'MONTHLY')).toEqual([
      ['installation.date', 'a'],
      ['removal.location', 'b'],
      ['planDay', 'c'],
      ['zones', 'd'],
      ['title', 'e'],
    ])
    expect(formErrors({ paymentPlan: 'c' }, 'SINGLE')).toEqual([['planDate', 'c']])
  })
})

describe('CampaignFormPage', () => {
  afterEach(() => vi.restoreAllMocks())

  const render = (path: string, setup: (qc: QueryClient) => void = () => {}) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity } } })
    setup(qc)
    const router = createMemoryRouter(
      [
        { path: '/agency/campaigns/new', element: createElement(CampaignFormPage) },
        { path: '/agency/campaigns/:id/edit', element: createElement(CampaignFormPage) },
      ],
      { initialEntries: [path] },
    )
    return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(RouterProvider, { router })))
  }

  it('a carregar o rascunho não mostra o formulário', () => {
    vi.spyOn(endpoints, 'agencyCampaign').mockReturnValue(new Promise(() => {}))
    expect(render('/agency/campaigns/c1/edit')).not.toContain('Guardar rascunho')
  })

  it('uma campanha nova pede para guardar antes de publicar', () => {
    const html = render('/agency/campaigns/new')
    expect(html).toContain('Nova campanha')
    expect(html).toContain('Guarde o rascunho para poder publicar.')
    expect(html).not.toContain('Publicar campanha')
  })

  it('o rascunho abre preenchido e pode ser publicado', () => {
    const html = render('/agency/campaigns/c1/edit', (qc) => qc.setQueryData(qk.campaign('c1'), draft))
    expect(html).toContain('Rascunho · Verão Fresco')
    expect(html).toContain('30 veículos')
    expect(html).toContain('Publicar campanha')
  })

  it('critério 4: depois de publicada, já não se edita', () => {
    const html = render('/agency/campaigns/c1/edit', (qc) => qc.setQueryData(qk.campaign('c1'), { ...draft, status: 'OPEN' }))
    expect(html).toContain('Esta campanha já foi publicada')
    expect(html).not.toContain('Guardar rascunho')
  })

  it('critério 6: mostra a sugestão com o detalhe do cálculo', () => {
    const values = formOf(draft)
    const input = {
      monthlyAmount: 120,
      categories: values.categories,
      districts: ['Lisboa', 'Porto'],
      startsOn: values.startsOn,
      endsOn: values.endsOn,
      applicationTypes: values.applicationTypes,
      vinylSize: values.vinylSize,
      vehiclesRequired: 30,
    }
    const html = render('/agency/campaigns/c1/edit', (qc) => {
      qc.setQueryData(qk.campaign('c1'), draft)
      qc.setQueryData(['quote', input], {
        suggestedMonthly: 120,
        monthlyAmount: 120,
        amountPerVehicle: 360,
        months: 3,
        breakdown: [{ category: 'STANDARD', perVehicle: 360 }],
        factors: [{ label: 'Fator cidade', value: '×1.15' }],
        participantsTotal: 10800,
        platformFee: 450,
        agencyTotal: 11250,
      })
    })
    expect(html).toContain('Fator cidade')
    expect(html).toContain('×1.15')
    expect(html).toContain('Gestão da Via Media')
  })

  it('com erro mostra o motivo e «Tentar de novo»', async () => {
    const error = new ApiError({ type: 'about:blank', title: 'Não encontrado', status: 404, detail: 'Campanha não encontrada.' })
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    await qc.prefetchQuery({ queryKey: qk.campaign('c1'), queryFn: () => Promise.reject(error) })
    const failed = qc.getQueryCache().find({ queryKey: qk.campaign('c1') })!.state
    const html = render('/agency/campaigns/c1/edit', (client) => client.getQueryCache().build(client, { queryKey: qk.campaign('c1') }, failed))
    expect(html).toContain('O que procura não existe ou já foi removido.')
    expect(html).toContain('Tentar de novo')
  })
})
