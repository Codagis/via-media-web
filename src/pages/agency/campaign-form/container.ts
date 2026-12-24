import { usePlan } from '@/components/agency/plan'
import { API_MODE, ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import { storeFile } from '@/shared/api/files'
import type { ApplicationType, CampaignDetail, CampaignInput, CampaignZone, Category, PlaceAndTime } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { deviceNow } from '@/shared/lib/clock'
import { DEFAULT_INSTALL_DEFAULTS, MUNICIPALITIES } from '@/shared/lib/format'
import { logoImage } from '@/shared/lib/image'
import { toast, useAction } from '@/shared/ui/feedback'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useForm, useWatch, type FieldPath } from 'react-hook-form'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { z } from 'zod'

/** Hoje em Lisboa, como a API o conta. */
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(deviceNow())

/** O valor escrito com vírgula ou com ponto. */
export const amountOf = (v: unknown) => (String(v ?? '').trim() ? Number(String(v).trim().replace(',', '.')) : undefined)

export const place = z.object({
  date: z.string().min(1, 'Indique a data.'),
  time: z.string().min(1, 'Indique a hora.'),
  location: z.string().trim().min(1, 'Indique a morada.').max(300, 'A morada tem no máximo 300 caracteres.'),
})

const RULE_LIMIT = 300

export const rulesOf = (text: string) =>
  text
    .split('\n')
    .map((r) => r.trim())
    .filter(Boolean)

/** As regras da API (T-02.02). A marca com contrato direto não escolhe cliente: a campanha é dela. */
export const campaignSchema = (directBrand = false) =>
  z
    .object({
      advertiserOrgId: z.string().nullable(),
      logoFileId: z.string().nullable(),
      title: z.string().trim().min(1, 'Indique o título da campanha.').max(200, 'O título tem no máximo 200 caracteres.'),
      categories: z.array(z.enum(['STANDARD', 'GREEN', 'PLUS', 'PREMIUM'])).min(1, 'Escolha pelo menos uma categoria.'),
      audience: z.enum(['ALL', 'FLEETS', 'INDEPENDENTS']),
      zones: z
        .array(
          z.object({
            scope: z.enum(['NATIONAL', 'DISTRICT', 'MUNICIPALITY']),
            district: z.string().nullable(),
            municipality: z.string().nullable(),
            vehicles: z.number().int().min(1),
            excluded: z.array(z.string()).optional(),
          }),
        )
        .min(1, 'Indique pelo menos uma zona.')
        .max(50, 'Indique no máximo 50 zonas.'),
      monthlyAmount: z.preprocess(
        amountOf,
        z
          .number({ required_error: 'Indique o valor por mês em cada carro.', invalid_type_error: 'Indique o valor por mês em cada carro.' })
          .positive('Indique o valor por mês em cada carro.')
          .max(99_999_999, 'O valor é demasiado alto.')
          .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use no máximo duas casas decimais.'),
      ),
      planKind: z.enum(['SINGLE', 'MONTHLY']),
      planDate: z.string(),
      planDay: z.coerce.number().int().min(1, 'Escolha um dia entre 1 e 31.').max(31, 'Escolha um dia entre 1 e 31.'),
      startsOn: z.string().min(1, 'Indique a data de início.'),
      endsOn: z.string().min(1, 'Indique a data de fim.'),
      applicationTypes: z
        .array(z.enum(['FRONT_DOORS', 'REAR_DOORS', 'FRONT_FENDERS', 'ROOF', 'WINDSHIELD', 'REAR_WINDOW', 'INTERIOR', 'FULL_WRAP']))
        .min(1, 'Escolha pelo menos um local de aplicação.'),
      interiorItems: z.array(z.string()),
      vinylSize: z.enum(['SMALL', 'MEDIUM', 'LARGE']),
      minDailyKm: z.union([z.literal(''), z.coerce.number().int('Indique um número inteiro.').min(1, 'Indique pelo menos 1 km.')]).optional(),
      installation: place,
      hasRemoval: z.boolean(),
      removal: z.object({ date: z.string(), time: z.string(), location: z.string() }),
      conditions: z.string().max(5000, 'As condições têm no máximo 5000 caracteres.'),
      installRules: z
        .string()
        .refine((v) => rulesOf(v).length <= 30, 'Indique no máximo 30 regras de instalação.')
        .refine((v) => rulesOf(v).every((r) => r.length <= RULE_LIMIT), `Cada regra tem no máximo ${RULE_LIMIT} caracteres.`),
    })
    .superRefine((v, ctx) => {
      const problem = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: path.split('.'), message })
      const now = today()
      if (!directBrand && !v.advertiserOrgId) problem('advertiserOrgId', 'Escolha a marca entre os seus clientes.')
      if (v.startsOn < now) problem('startsOn', 'A campanha não pode começar no passado.')
      if (v.endsOn <= v.startsOn) problem('endsOn', 'O fim tem de ser depois do início.')
      if (v.installation.date > v.startsOn) problem('installation.date', 'A instalação tem de ser até ao início da campanha.')
      else if (v.installation.date < now) problem('installation.date', 'A instalação não pode ser no passado.')
      if (v.applicationTypes.includes('INTERIOR') && !v.interiorItems.length) problem('interiorItems', 'Indique o que vai no interior do veículo.')
      if (v.planKind === 'SINGLE' && !v.planDate) problem('planDate', 'Indique a data do pagamento.')
      if (!v.hasRemoval) return
      for (const issue of place.safeParse(v.removal).error?.issues ?? []) problem(`removal.${issue.path[0]}`, issue.message)
      if (v.removal.date && v.removal.date < v.endsOn) problem('removal.date', 'A remoção tem de ser no fim da campanha ou depois.')
    })

export type FormValues = z.infer<ReturnType<typeof campaignSchema>>

export const addDays = (n: number) => new Date(deviceNow() + n * 86_400_000).toISOString().slice(0, 10)

export const MONTH_DAYS = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1) }))

export const districtsOf = (zones: CampaignZone[]) => [...new Set(zones.flatMap((z) => z.district ?? []))]

export function toInput({ hasRemoval, installRules, planKind, planDate, planDay, ...v }: FormValues): CampaignInput {
  return {
    ...v,
    paymentPlan: planKind === 'SINGLE' ? { kind: 'SINGLE', date: planDate } : { kind: 'MONTHLY', day: planDay },
    minDailyKm: v.minDailyKm ? Number(v.minDailyKm) : null,
    removal: hasRemoval ? v.removal : null,
    removalByInstaller: hasRemoval,
    conditions: v.conditions.trim() || null,
    installRules: rulesOf(installRules),
    interiorItems: v.applicationTypes.includes('INTERIOR') ? v.interiorItems : [],
  }
}

/** A API pode devolver a hora com segundos; o campo só usa horas e minutos. */
const placeForm = (p: PlaceAndTime) => ({ date: p.date, time: p.time.slice(0, 5), location: p.location })

/** O formulário preenchido com o rascunho guardado. */
export function formOf(c: CampaignDetail): FormValues {
  const plan = c.paymentPlan
  return {
    advertiserOrgId: c.advertiserOrgId,
    logoFileId: c.logoFileId ?? null,
    title: c.title,
    categories: c.categories,
    audience: c.audience ?? 'ALL',
    zones: c.zones,
    monthlyAmount: c.monthlyAmount,
    planKind: plan.kind,
    planDate: plan.kind === 'SINGLE' ? plan.date : '',
    planDay: plan.kind === 'MONTHLY' ? plan.day : 5,
    startsOn: c.startsOn,
    endsOn: c.endsOn,
    applicationTypes: c.applicationTypes,
    interiorItems: c.interiorItems ?? [],
    vinylSize: c.vinylSize,
    minDailyKm: c.minDailyKm || '',
    installation: placeForm(c.installation),
    hasRemoval: !!c.removal,
    removal: c.removal ? placeForm(c.removal) : { date: '', time: '09:00', location: '' },
    conditions: c.conditions ?? '',
    installRules: c.installRules.join('\n'),
  }
}

export const newForm = (district: string | null, category: Category | null): FormValues => ({
  advertiserOrgId: null,
  logoFileId: null,
  title: '',
  categories: [category ?? 'STANDARD'],
  audience: 'ALL',
  zones: district ? [{ scope: 'DISTRICT', district, municipality: null, vehicles: 10 }] : [],
  monthlyAmount: 70,
  planKind: 'MONTHLY',
  planDate: addDays(51),
  planDay: 5,
  startsOn: addDays(21),
  endsOn: addDays(81),
  applicationTypes: ['FRONT_DOORS', 'REAR_DOORS'],
  interiorItems: [],
  vinylSize: 'MEDIUM',
  minDailyKm: '',
  installation: { date: addDays(19), time: '09:00', location: '' },
  hasRemoval: false,
  removal: { date: addDays(82), time: '09:00', location: '' },
  conditions: 'O veículo circula com o vinil durante todo o período e mantém a app com localização ativa.',
  installRules: '',
})

/** O campo do formulário onde aparece cada erro da API (que fala de `installation`, `paymentPlan`, `zones[0].vehicles`…). */
export function formErrors(fields: Record<string, string>, planKind: FormValues['planKind']): [FieldPath<FormValues>, string][] {
  const fieldOf = (key: string): string => {
    const root = key.split(/[.[]/)[0]
    if (root === 'paymentPlan') return planKind === 'SINGLE' ? 'planDate' : 'planDay'
    if (root === 'removalByInstaller') return 'removal.date'
    if (root === 'installation' || root === 'removal') return key === root ? `${root}.date` : key
    return root
  }
  return Object.entries(fields).map(([key, message]) => [fieldOf(key) as FieldPath<FormValues>, message])
}

/** Estado e ações de ZoneQty. */
export function useZoneQty({ zone }: Pick<{ zone: CampaignZone; onChange: (n: number) => void }, 'zone'>) {
  const [text, setText] = useState(String(zone.vehicles))
  return { text, setText }
}

/** Estado e ações de ZoneCouncils. */
export function useZoneCouncils({ zone }: Pick<{ zone: CampaignZone; onChange: (excluded: string[]) => void }, 'zone'>) {
  const all = MUNICIPALITIES[zone.district ?? ''] ?? []
  const excluded = zone.excluded ?? []
  const kept = all.filter((m) => !excluded.includes(m))
  return { all, excluded, kept }
}

/** Estado e ações de ZonePicker. */
export function useZonePicker({
  value,
  onChange,
}: Pick<{ value: CampaignZone[]; onChange: (zones: CampaignZone[]) => void; error?: string }, 'value' | 'onChange'>) {
  const [district, setDistrict] = useState('')
  const [municipality, setMunicipality] = useState('')
  const [vehicles, setVehicles] = useState('10')
  const [invalid, setInvalid] = useState<string>()
  const national = value.some((z) => z.scope === 'NATIONAL')
  const total = value.reduce((s, z) => s + z.vehicles, 0)
  const add = () => {
    if (!district) return setInvalid('Escolha o distrito.')
    const m = municipality || null
    const n = Number(vehicles)
    if (!Number.isInteger(n) || n < 1) return setInvalid('Indique quantos carros quer neste local.')
    if (value.some((z) => z.district === district && z.municipality === m))
      return setInvalid('Esse local já foi adicionado: altere a quantidade na lista abaixo.')
    // O distrito inteiro já inclui os concelhos dele.
    onChange([
      ...value.filter((z) => !(m === null && z.district === district)),
      { scope: m ? 'MUNICIPALITY' : 'DISTRICT', district, municipality: m, vehicles: n },
    ])
    setDistrict('')
    setMunicipality('')
    setInvalid(undefined)
  }
  return { district, setDistrict, municipality, setMunicipality, vehicles, setVehicles, invalid, setInvalid, national, total, add }
}

/** Estado e ações de CampaignFormPage. */
export function useCampaignFormPage() {
  const { id } = useParams()
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const existing = useQuery({ queryKey: qk.campaign(id ?? 'new'), queryFn: () => endpoints.agencyCampaign(id!), enabled: !!id })
  // Muda a cada recarregamento pedido pela pessoa: o formulário recomeça com o que está guardado.
  const [revision, setRevision] = useState(0)
  const reload = async () => {
    await existing.refetch()
    setRevision((r) => r + 1)
  }
  return { id, search, navigate, existing, revision, reload }
}

/** O logótipo: o que a pessoa acabou de escolher, ou o que a campanha já tem. */
export function useCampaignLogo(campaign?: CampaignDetail) {
  const [picked, setPicked] = useState<{ id: string; preview: string } | null>(null)
  // Na API, os ficheiros são privados: a imagem abre-se com um link temporário.
  const savedId = API_MODE === 'http' ? campaign?.logoFileId : null
  const saved = useQuery({
    queryKey: ['file-url', savedId],
    queryFn: () => endpoints.fileDownloadUrl(savedId!),
    enabled: !!savedId,
    retry: false,
    staleTime: 60_000,
  })
  const pick = useMutation({
    mutationFn: async (file: File) => {
      const { preview, image } = await logoImage(file)
      return { id: await storeFile(image), preview }
    },
    onSuccess: setPicked,
    onError: (e) => toast.fromError(e),
  })
  const srcOf = (fileId: string | null) => {
    if (!fileId) return null
    if (picked?.id === fileId) return picked.preview
    return API_MODE === 'http' ? (saved.data?.url ?? null) : (campaign?.logoUrl ?? null)
  }
  return { pick, srcOf }
}

/** Estado e ações de CampaignForm. */
export function useCampaignForm({
  campaign,
  initialDistrict,
  initialCategory,
  onSaved,
}: {
  campaign?: CampaignDetail
  initialDistrict: string | null
  initialCategory: Category | null
  onSaved: (c: CampaignDetail) => void
}) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [confirmPublish, setConfirmPublish] = useState(false)
  const [outdated, setOutdated] = useState(false)
  const { data: me } = useMe()
  const directBrand = !!me?.directBrand
  // Os padrões e o pacote da empresa ainda não vêm da API (T-02.12): sem eles, a API aplica os da empresa ao guardar.
  const company = useQuery({ queryKey: qk.myOrg, queryFn: endpoints.myOrg, enabled: API_MODE !== 'http' })
  const clients = useQuery({ queryKey: qk.clientList({}), queryFn: () => endpoints.clients(), enabled: !!me && !directBrand })
  const standards = company.data ? { ...DEFAULT_INSTALL_DEFAULTS, ...company.data.installDefaults } : null
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    reset,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<FormValues>({
    resolver: zodResolver(campaignSchema(directBrand)),
    defaultValues: campaign ? formOf(campaign) : newForm(initialDistrict, initialCategory),
  })
  const doesRemoval = standards?.doesRemoval
  useEffect(() => {
    if (!campaign && doesRemoval !== undefined && !dirtyFields.hasRemoval) setValue('hasRemoval', doesRemoval)
  }, [campaign, doesRemoval, dirtyFields.hasRemoval, setValue])
  const paymentBy = campaign?.paymentBy ?? (company.data ? (company.data.servicePackage === 'PLATFORM_ONLY' ? 'AGENCY' : 'VIA_MEDIA') : null)
  const svc = usePlan()
  const logo = useCampaignLogo(campaign)
  const watched = useWatch({ control })
  const selectedClient = clients.data?.content.find((c) => c.id === watched.advertiserOrgId)
  const brandName = selectedClient?.name ?? (directBrand ? me?.orgName : campaign?.advertiserName) ?? 'Logo'
  const monthly = amountOf(watched.monthlyAmount) || 0
  const quoteInput = useMemo(
    () => ({
      monthlyAmount: monthly > 0 ? Math.round(monthly * 100) / 100 : null,
      categories: (watched.categories ?? []) as Category[],
      districts: districtsOf((watched.zones ?? []) as CampaignZone[]),
      startsOn: watched.startsOn ?? '',
      endsOn: watched.endsOn ?? '',
      applicationTypes: (watched.applicationTypes ?? []) as ApplicationType[],
      vinylSize: watched.vinylSize ?? 'MEDIUM',
      vehiclesRequired: ((watched.zones ?? []) as CampaignZone[]).reduce((s, z) => s + z.vehicles, 0) || 1,
    }),
    [monthly, watched.categories, watched.zones, watched.startsOn, watched.endsOn, watched.applicationTypes, watched.vinylSize],
  )
  const [debounced, setDebounced] = useState(quoteInput)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(quoteInput), 350)
    return () => clearTimeout(t)
  }, [quoteInput])
  const canQuote = debounced.categories.length > 0 && debounced.applicationTypes.length > 0 && !!debounced.startsOn && debounced.endsOn > debounced.startsOn
  const quote = useQuery({
    queryKey: ['quote', debounced],
    queryFn: () => endpoints.quote(debounced),
    enabled: canQuote,
    placeholderData: canQuote ? (p) => p : undefined,
  })
  const save = useAction(
    (v: FormValues) => (campaign ? endpoints.updateCampaign(campaign.id, { ...toInput(v), version: campaign.version }) : endpoints.createCampaign(toInput(v))),
    { success: 'Rascunho guardado' },
  )
  /** Guarda e devolve a campanha, ou `null` se a API a recusou (os erros ficam nos campos). */
  const saveDraft = async (v: FormValues) => {
    try {
      const c = await save.mutateAsync(v)
      qc.setQueryData(qk.campaign(c.id), c)
      void qc.invalidateQueries({ queryKey: qk.agencyCampaigns })
      reset(formOf(c))
      onSaved(c)
      return c
    } catch (e) {
      if (!(e instanceof ApiError)) return null
      for (const [field, message] of formErrors(e.fieldErrors, v.planKind)) setError(field, { message })
      if (e.status === 409 && campaign) setOutdated(true)
      return null
    }
  }
  const publish = useAction((cid: string) => endpoints.publishCampaign(cid), {
    success: 'Campanha publicada: os termos ficaram congelados',
    invalidate: [qk.campaigns],
    onSuccess: (c) => navigate(`/agency/campaigns/${c.id}`),
  })
  const onSubmit = handleSubmit(async (v) => void (await saveDraft(v)))
  // Guarda primeiro: o contrato congela exatamente o que está no ecrã.
  const askPublish = handleSubmit(async (v) => {
    if (!isDirty || (await saveDraft(v))) setConfirmPublish(true)
  })
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  return {
    confirmPublish,
    setConfirmPublish,
    outdated,
    me,
    directBrand,
    clients,
    standards,
    register,
    control,
    setValue,
    errors,
    paymentBy,
    svc,
    logo,
    watched,
    monthly,
    brandName,
    quoteInput,
    canQuote,
    quote,
    save,
    publish,
    onSubmit,
    askPublish,
    toggle,
  }
}
