import { ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import { errorMessage } from '@/shared/api/errors'
import type {
  CompanySignupInput,
  CompanySignupResult,
  CompanySignupType,
  IndependentSignupInput,
  IndependentSignupResult,
  SignupType,
} from '@/shared/api/types'
import { useSessionRedirect } from '@/shared/auth/session'
import { useTurnstile } from '@/shared/auth/turnstile'
import { companySignupErrors, companySignupRequest, independentSignupErrors, independentSignupRequest, signupErrorGroup } from '@/shared/lib/signup'
import { carCategories, catalogEntry } from '@/shared/lib/vehicleList'
import { toast } from '@/shared/ui/feedback'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Building2, Car, Megaphone } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export type SignupOption = { type: SignupType; icon: typeof Car; title: string; text: string; next: string }

export const OPTIONS: SignupOption[] = [
  {
    type: 'FLEET',
    icon: Building2,
    title: 'Frota',
    text: 'Empresa com vários carros: regista veículos e motoristas, e recebe os pagamentos.',
    next: 'Depois de entrar, envie o IBAN, a certidão permanente e a identificação do gerente em Empresa. A Via Media confere os dados e ativa a conta. Os motoristas entram com o link que a frota envia.',
  },
  {
    type: 'INDEPENDENT',
    icon: Car,
    title: 'Motorista independente',
    text: 'Dono do próprio carro: regista-se com o veículo e recebe diretamente.',
    next: 'Depois de entrar, envie o comprovativo do IBAN, o Cartão de Cidadão e o certificado de matrícula em «Complete o seu registo». A Via Media confere os dados e ativa a conta. Com o certificado de matrícula aprovado, o carro passa a receber campanhas.',
  },
  {
    type: 'AGENCY',
    icon: Megaphone,
    title: 'Empresa de publicidade ou marca',
    text: 'Lança campanhas: para as marcas clientes ou, com contrato direto, para a própria marca.',
    next: 'Depois de entrar, envie o IBAN e os documentos em Dados da empresa. A Via Media confere os dados e ativa a conta. As marcas clientes são cadastradas por si, em Clientes.',
  },
]

export const isCompanyType = (type: SignupType): type is CompanySignupType => type === 'AGENCY' || type === 'FLEET'

export const EMPTY_COMPANY: Omit<CompanySignupInput, 'type'> = {
  directBrand: false,
  companyName: '',
  nif: '',
  companyEmail: '',
  address: '',
  postalCode: '',
  district: '',
  municipality: '',
  name: '',
  email: '',
  phone: '',
  acceptedTerms: false,
}

/** Planos da agência: a carregar, com erro, sem nenhum para escolher ou prontos. */
export function plansState(q: { isPending: boolean; isError: boolean; data?: unknown[] }) {
  if (q.isPending) return 'loading' as const
  if (q.isError) return 'error' as const
  if (!q.data?.length) return 'empty' as const
  return 'ready' as const
}

/** Estado e ações de SignupPage. */
export function useSignupPage() {
  const [type, setType] = useState<SignupType | null>(null)
  const option = OPTIONS.find((o) => o.type === type)
  // Quem já tem sessão no Keycloak não cria conta: vai para a área do seu papel.
  const { checking, home } = useSessionRedirect()
  return { setType, option, options: OPTIONS, checking, home }
}

/**
 * Funil do cadastro: começa um registo ao abrir o formulário e regista onde a pessoa encontrou erros. A conclusão
 * é a API que a faz, ao receber o `trackId` no cadastro. As falhas do funil nunca impedem o cadastro.
 */
function useSignupTrack(type: 'AGENCY' | 'FLEET' | 'INDEPENDENT') {
  const track = useRef<Promise<string | undefined> | null>(null)
  useEffect(() => {
    track.current ??= endpoints
      .trackSignup({ type, step: 'STARTED' })
      .then((r) => r.id)
      .catch(() => undefined)
  }, [type])
  const id = () => track.current ?? Promise.resolve(undefined)
  const error = (fields: string[]) => {
    void id().then((trackId) => {
      if (trackId) endpoints.trackSignup({ id: trackId, type, step: 'ERROR', errorGroup: signupErrorGroup(fields, type === 'INDEPENDENT') }).catch(() => null)
    })
  }
  return { id, error }
}

/** Estado e ações do cadastro de agência, marca direta ou frota (T-00.02), ligado à API. */
export function useCompanySignupForm(type: CompanySignupType) {
  const [f, setF] = useState<Omit<CompanySignupInput, 'type'>>(EMPTY_COMPANY)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [done, setDone] = useState<CompanySignupResult | null>(null)
  const plans = useQuery({ queryKey: ['plans'], queryFn: endpoints.plans, enabled: type === 'AGENCY' })
  const plansStatus = type === 'AGENCY' ? plansState(plans) : 'ready'
  const track = useSignupTrack(type)
  const turnstile = useTurnstile()

  const create = useMutation({
    mutationFn: async (body: CompanySignupInput) => endpoints.signup(companySignupRequest({ ...body, trackId: await track.id() })),
    onSuccess: (r) => setDone(r),
    onError: (e) => {
      const fields = e instanceof ApiError ? e.fieldErrors : {}
      setErrors(fields)
      setFormError(errorMessage(e).detail)
      track.error(Object.keys(fields))
      turnstile.reset()
    },
  })

  const submit = () => {
    if (create.isPending) return
    const body: CompanySignupInput = { ...f, type, captchaToken: turnstile.token || undefined }
    const local = companySignupErrors(body)
    if (turnstile.enabled && !turnstile.token) local.captchaToken = 'Confirme que não é um robô.'
    setErrors(local)
    setFormError(null)
    if (Object.keys(local).length) {
      setFormError('Verifique os dados assinalados.')
      track.error(Object.keys(local))
      return
    }
    create.mutate(body)
  }

  /** Muda um campo e apaga o erro dele (o resto fica até ao próximo envio). */
  const put = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((x) => ({ ...x, [k]: v }))
    setErrors(({ [k]: _, ...rest }) => rest)
  }
  const text = (k: 'companyName' | 'companyEmail' | 'address' | 'name' | 'email') => (e: React.ChangeEvent<HTMLInputElement>) => put(k, e.target.value)
  const place = (district: string, municipality: string) => {
    setF((x) => ({ ...x, district, municipality }))
    setErrors(({ district: _d, municipality: _m, ...rest }) => rest)
  }

  /** Só na demonstração: dados fictícios válidos. */
  const fillExample = async () => {
    try {
      const x = await endpoints.signupExample(type)
      setF((cur) => ({
        ...cur,
        companyName: x.companyName,
        nif: x.nif,
        companyEmail: x.companyEmail,
        address: x.address,
        postalCode: x.postalCode,
        district: x.vehicle.district,
        municipality: x.vehicle.municipality,
        name: x.name,
        email: x.email,
        phone: x.phone,
      }))
      setErrors({})
    } catch (e) {
      toast.fromError(e)
    }
  }

  const blocked = type === 'AGENCY' && plansStatus !== 'ready'
  /** Depois do cadastro, o foco vai para o título da confirmação (leitores de ecrã e teclado). */
  const focus = (el: HTMLElement | null) => el?.focus()
  return { f, errors, formError, done, plans, plansStatus, turnstile, create, submit, put, text, place, fillExample, blocked, focus }
}

export const EMPTY_INDEPENDENT: IndependentSignupInput = {
  name: '',
  email: '',
  phone: '',
  nif: '',
  vatRegime: 'EXEMPT',
  iban: '',
  vehicle: { plate: '', brand: '', model: '', manufactureYear: 0, bodyType: '', district: '', municipality: '', habitualZone: '', modelRequestNote: '' },
  acceptedTerms: false,
}

/** Uma lista do formulário (marcas e modelos, carroçarias): a carregar, com erro, vazia ou pronta. */
export function listState(q: { isPending: boolean; isError: boolean; data?: unknown[] }) {
  return plansState(q)
}

/**
 * Estado e ações do cadastro do motorista independente (T-00.03), ligado à API: os dados pessoais, o IBAN, o
 * primeiro veículo (com as listas da API) e os termos. Sem senha nem ficheiros: o comprovativo do IBAN, o Cartão de
 * Cidadão e o certificado de matrícula enviam-se depois de entrar, em «Complete o seu registo».
 */
export function useIndependentSignupForm() {
  const [f, setF] = useState<IndependentSignupInput>(EMPTY_INDEPENDENT)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [done, setDone] = useState<IndependentSignupResult | null>(null)
  const catalog = useQuery({ queryKey: qk.catalog, queryFn: endpoints.vehicleCatalog, staleTime: 60 * 60_000 })
  const bodyTypes = useQuery({ queryKey: qk.bodyTypes, queryFn: endpoints.bodyTypes, staleTime: 24 * 60 * 60_000 })
  const listsStatus = [listState(catalog), listState(bodyTypes)].find((x) => x !== 'ready') ?? 'ready'
  const track = useSignupTrack('INDEPENDENT')
  const turnstile = useTurnstile()
  /** «O meu carro não está na lista»: a marca e o modelo escrevem-se à mão e segue uma observação para a Via Media. */
  const [manual, setManual] = useState(false)
  const v = f.vehicle
  const entry = catalogEntry(catalog.data, v.brand, v.model)
  /** Marca e modelo escritos que não estão na lista: o cadastro passa e nasce o pedido de inclusão. */
  const outOfList = !!v.brand.trim() && !!v.model.trim() && !entry
  const categories = carCategories(entry, v.manufactureYear)

  const create = useMutation({
    mutationFn: async (body: IndependentSignupInput) =>
      endpoints.signupIndependent(independentSignupRequest({ ...body, trackId: await track.id() }, !outOfList)),
    onSuccess: (r) => setDone(r),
    onError: (e) => {
      const fields = e instanceof ApiError ? e.fieldErrors : {}
      setErrors(fields)
      setFormError(errorMessage(e).detail)
      track.error(Object.keys(fields))
      turnstile.reset()
    },
  })

  const submit = () => {
    if (create.isPending) return
    const body: IndependentSignupInput = { ...f, captchaToken: turnstile.token || undefined }
    const local = independentSignupErrors(body)
    if (turnstile.enabled && !turnstile.token) local.captchaToken = 'Confirme que não é um robô.'
    setErrors(local)
    setFormError(null)
    if (Object.keys(local).length) {
      setFormError('Verifique os dados assinalados.')
      track.error(Object.keys(local))
      return
    }
    create.mutate(body)
  }

  /** Muda um campo e apaga o erro dele (o resto fica até ao próximo envio). */
  const put = <K extends keyof IndependentSignupInput>(k: K, value: IndependentSignupInput[K]) => {
    setF((x) => ({ ...x, [k]: value }))
    setErrors(({ [k]: _, ...rest }) => rest)
  }
  /** O mesmo para os campos do veículo (os erros da API vêm como `vehicle.plate`). */
  const putVehicle = (patch: Partial<IndependentSignupInput['vehicle']>) => {
    setF((x) => ({ ...x, vehicle: { ...x.vehicle, ...patch } }))
    setErrors((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => !Object.keys(patch).some((p) => k === `vehicle.${p}`))))
  }

  /** Só na demonstração: dados fictícios válidos. */
  const fillExample = async () => {
    try {
      const x = await endpoints.signupExample('INDEPENDENT')
      setF((cur) => ({
        ...cur,
        name: x.name,
        email: x.email,
        phone: x.phone,
        nif: x.nif,
        vatRegime: x.vatRegime ?? 'EXEMPT',
        iban: x.iban,
        vehicle: {
          ...cur.vehicle,
          plate: x.vehicle.plate,
          brand: x.vehicle.brand,
          model: x.vehicle.model,
          manufactureYear: x.vehicle.year,
          bodyType: 'SEDAN',
          district: x.vehicle.district,
          municipality: x.vehicle.municipality,
        },
      }))
      setErrors({})
    } catch (e) {
      toast.fromError(e)
    }
  }

  const toggleManual = (on: boolean) => {
    setManual(on)
    putVehicle({ brand: '', model: '', modelRequestNote: '' })
  }

  const focus = (el: HTMLElement | null) => el?.focus()
  return {
    manual,
    toggleManual,
    f,
    errors,
    formError,
    done,
    catalog,
    bodyTypes,
    listsStatus,
    turnstile,
    create,
    submit,
    put,
    putVehicle,
    fillExample,
    focus,
    entry,
    outOfList,
    categories,
  }
}
