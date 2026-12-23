import { usePlan } from '@/components/agency/plan'
import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { ApplicationType, Campaign, CampaignInput, CampaignZone, Category } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { deviceNow } from '@/shared/lib/clock'
import { DEFAULT_INSTALL_DEFAULTS, MUNICIPALITIES, NATIONAL_ZONE } from '@/shared/lib/format'
import { useAction } from '@/shared/ui/feedback'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { z } from 'zod'

export const place = z.object({
  date: z.string().min(1, 'Data obrigatória'),
  time: z.string().min(1, 'Hora'),
  location: z.string().min(3, 'Local obrigatório'),
})

export const schema = z
  .object({
    advertiserOrgId: z.string().nullable(),
    logoUrl: z.string().nullable(),
    title: z.string().min(3, 'Dê um nome à campanha'),
    categories: z.array(z.enum(['STANDARD', 'GREEN', 'PLUS', 'PREMIUM'])).min(1, 'Escolha pelo menos uma categoria'),
    audience: z.enum(['ALL', 'FLEETS', 'INDEPENDENTS']),
    zones: z
      .array(
        z.object({ district: z.string(), municipality: z.string().nullable(), vehicles: z.number().int().min(1), excluded: z.array(z.string()).optional() }),
      )
      .min(1, 'Indique pelo menos um local'),
    monthlyAmount: z.coerce.number({ invalid_type_error: 'Indique o valor' }).positive('Indique o valor por mês'),
    planKind: z.enum(['SINGLE', 'MONTHLY']),
    planDate: z.string(),
    planDay: z.coerce.number().int().min(1, 'Entre 1 e 31').max(31, 'Entre 1 e 31'),
    startsOn: z.string().min(1, 'Obrigatório'),
    endsOn: z.string().min(1, 'Obrigatório'),
    applicationTypes: z
      .array(z.enum(['PORTAS_DIANTEIRAS', 'PORTAS_TRASEIRAS', 'GUARDA_LAMAS_DIANTEIROS', 'TEJADILHO', 'PARA_BRISAS', 'VIDRO_TRASEIRO', 'INTERIOR', 'INTEGRAL']))
      .min(1, 'Escolha pelo menos um local'),
    interiorItems: z.array(z.string()),
    vinylSize: z.enum(['S', 'M', 'L']),
    minDailyKm: z.union([z.coerce.number().int().min(1), z.literal('')]).optional(),
    installation: place,
    hasRemoval: z.boolean(),
    removal: z.object({ date: z.string(), time: z.string(), location: z.string() }),
    conditions: z.string().min(10, 'Descreva as condições específicas'),
    installRules: z.string(),
  })
  .refine((v) => v.endsOn > v.startsOn, { path: ['endsOn'], message: 'O fim tem de ser depois do início' })
  .refine((v) => !v.applicationTypes.includes('INTERIOR') || v.interiorItems.length > 0, {
    path: ['interiorItems'],
    message: 'Escolha o que vai no interior do veículo',
  })
  .refine((v) => v.planKind === 'MONTHLY' || !!v.planDate, { path: ['planDate'], message: 'Indique a data do pagamento' })
  .refine((v) => !v.installation.date || v.installation.date <= v.startsOn, { path: ['installation', 'date'], message: 'A instalação é até ao início' })
  .refine((v) => !v.hasRemoval || !!v.removal.date, { path: ['removal', 'date'], message: 'Data obrigatória' })
  .refine((v) => !v.hasRemoval || v.removal.location.trim().length >= 3, { path: ['removal', 'location'], message: 'Local obrigatório' })
  .refine((v) => !v.hasRemoval || !v.removal.date || v.removal.date >= v.endsOn, { path: ['removal', 'date'], message: 'A remoção é depois do fim' })

export type FormValues = z.infer<typeof schema>

export const addDays = (n: number) => new Date(deviceNow() + n * 86_400_000).toISOString().slice(0, 10)

export const DEFAULT_LOCATION = 'WrapPro Oficina — Rua da Indústria 12, Loures'

export const MONTH_DAYS = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1) }))

export const districtsOf = (zones: CampaignZone[]) => [...new Set(zones.map((z) => z.district).filter((d) => d !== NATIONAL_ZONE))]

export function toInput({ hasRemoval, installRules, planKind, planDate, planDay, ...v }: FormValues): CampaignInput {
  return {
    ...v,
    paymentPlan: planKind === 'SINGLE' ? { kind: 'SINGLE', date: planDate } : { kind: 'MONTHLY', day: planDay },
    minDailyKm: v.minDailyKm === '' || v.minDailyKm === undefined ? null : Number(v.minDailyKm),
    removal: hasRemoval ? v.removal : null,
    installRules: installRules
      .split('\n')
      .map((r) => r.trim())
      .filter(Boolean),
    interiorItems: v.applicationTypes.includes('INTERIOR') ? v.interiorItems : [],
  }
}

/** Estado e ações de ZoneQty. */
export function useZoneQty({ zone }: Pick<{ zone: CampaignZone; onChange: (n: number) => void }, 'zone'>) {
  const [text, setText] = useState(String(zone.vehicles))
  return { text, setText }
}

/** Estado e ações de ZoneCouncils. */
export function useZoneCouncils({ zone }: Pick<{ zone: CampaignZone; onChange: (excluded: string[]) => void }, 'zone'>) {
  const all = MUNICIPALITIES[zone.district] ?? []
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
  const national = value.some((z) => z.district === NATIONAL_ZONE)
  const total = value.reduce((s, z) => s + z.vehicles, 0)
  const add = () => {
    if (!district) return setInvalid('Escolha o distrito.')
    const m = municipality || null
    const n = Number(vehicles)
    if (!Number.isInteger(n) || n < 1) return setInvalid('Indique quantos carros quer neste local.')
    if (value.some((z) => z.district === district && z.municipality === m))
      return setInvalid('Esse local já foi adicionado: altere a quantidade na lista abaixo.')
    // O distrito inteiro já inclui os concelhos dele.
    onChange([...value.filter((z) => !(m === null && z.district === district)), { district, municipality: m, vehicles: n }])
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
  const existing = useQuery({ queryKey: qk.campaign(id ?? 'new'), queryFn: () => endpoints.campaign(id!), enabled: !!id })
  return { id, search, navigate, existing }
}

/** Estado e ações de CampaignForm. */
export function useCampaignForm({
  campaign,
  initialDistrict,
  initialCategory,
  onSaved,
}: Pick<
  {
    campaign?: Campaign
    initialDistrict: string | null
    initialCategory: Category | null
    onSaved: (c: Campaign) => void
  },
  'campaign' | 'initialDistrict' | 'initialCategory' | 'onSaved'
>) {
  const navigate = useNavigate()
  const [confirmPublish, setConfirmPublish] = useState(false)
  const { data: me } = useMe()
  const company = useQuery({ queryKey: qk.myOrg, queryFn: endpoints.myOrg })
  const clients = useQuery({ queryKey: qk.clientList({}), queryFn: () => endpoints.clients() })
  const standards = company.data?.installDefaults ?? DEFAULT_INSTALL_DEFAULTS
  const plan = campaign?.paymentPlan
  const defaults: FormValues = campaign
    ? {
        ...campaign,
        minDailyKm: campaign.minDailyKm ?? '',
        hasRemoval: !!campaign.removal,
        removal: campaign.removal ?? { date: '', time: '09:00', location: DEFAULT_LOCATION },
        installRules: campaign.installRules.join('\n'),
        interiorItems: campaign.interiorItems ?? [],
        audience: campaign.audience ?? 'ALL',
        planKind: plan?.kind ?? 'MONTHLY',
        planDate: plan?.kind === 'SINGLE' ? plan.date : addDays(51),
        planDay: plan?.kind === 'MONTHLY' ? plan.day : 5,
      }
    : {
        advertiserOrgId: null,
        logoUrl: null,
        title: '',
        categories: initialCategory ? [initialCategory] : ['STANDARD'],
        audience: 'ALL',
        zones: initialDistrict ? [{ district: initialDistrict, municipality: null, vehicles: 10 }] : [],
        monthlyAmount: 70,
        planKind: 'MONTHLY',
        planDate: addDays(51),
        planDay: 5,
        startsOn: addDays(21),
        endsOn: addDays(81),
        applicationTypes: ['PORTAS_DIANTEIRAS', 'PORTAS_TRASEIRAS'],
        interiorItems: [],
        vinylSize: 'M',
        minDailyKm: '',
        installation: { date: addDays(19), time: '09:00', location: DEFAULT_LOCATION },
        hasRemoval: false,
        removal: { date: addDays(82), time: '09:00', location: DEFAULT_LOCATION },
        conditions: 'O veículo circula com o vinil durante todo o período e mantém a app com localização ativa.',
        installRules: '',
      }
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: defaults })
  useEffect(() => {
    if (!campaign && company.data && !dirtyFields.hasRemoval) setValue('hasRemoval', standards.doesRemoval)
  }, [campaign, company.data, standards.doesRemoval, dirtyFields.hasRemoval, setValue])
  const payingAgency = company.data?.servicePackage === 'PLATFORM_ONLY'
  const svc = usePlan()
  const watched = useWatch({ control })
  const selectedClient = clients.data?.content.find((c) => c.id === watched.advertiserOrgId)
  const quoteInput = useMemo(
    () => ({
      monthlyAmount: Number(watched.monthlyAmount) || null,
      categories: (watched.categories ?? []) as Category[],
      districts: districtsOf((watched.zones ?? []) as CampaignZone[]),
      startsOn: watched.startsOn ?? '',
      endsOn: watched.endsOn ?? '',
      applicationTypes: (watched.applicationTypes ?? []) as ApplicationType[],
      vinylSize: watched.vinylSize ?? 'M',
      vehiclesRequired: ((watched.zones ?? []) as CampaignZone[]).reduce((s, z) => s + z.vehicles, 0) || 1,
    }),
    [watched.monthlyAmount, watched.categories, watched.zones, watched.startsOn, watched.endsOn, watched.applicationTypes, watched.vinylSize],
  )
  const [debounced, setDebounced] = useState(quoteInput)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(quoteInput), 350)
    return () => clearTimeout(t)
  }, [quoteInput])
  const validQuote = debounced.categories.length > 0 && debounced.startsOn && debounced.endsOn > debounced.startsOn
  const quote = useQuery({ queryKey: ['quote', debounced], queryFn: () => endpoints.quote(debounced), enabled: !!validQuote, placeholderData: (p) => p })
  const save = useAction(
    (v: FormValues) => (campaign ? endpoints.updateCampaign(campaign.id, { ...toInput(v), version: campaign.version }) : endpoints.createCampaign(toInput(v))),
    {
      success: 'Rascunho guardado',
      invalidate: [qk.campaigns],
      onSuccess: (c) => onSaved(c),
    },
  )
  const publish = useAction((cid: string) => endpoints.publishCampaign(cid), {
    success: 'Campanha publicada: termos congelados e frotas notificadas',
    invalidate: [qk.campaigns],
    onSuccess: (c) => navigate(`/agency/campaigns/${c.id}`),
  })
  const onSubmit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync(v)
    } catch (e) {
      if (e instanceof ApiError) for (const [k, msg] of Object.entries(e.fieldErrors)) setError(k as keyof FormValues, { message: msg })
    }
  })
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  return {
    confirmPublish,
    setConfirmPublish,
    me,
    company,
    clients,
    standards,
    register,
    control,
    handleSubmit,
    setValue,
    errors,
    isDirty,
    payingAgency,
    svc,
    watched,
    selectedClient,
    quoteInput,
    quote,
    save,
    publish,
    onSubmit,
    toggle,
  }
}
