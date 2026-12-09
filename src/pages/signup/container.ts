import { EMPTY_DRIVER_DATA } from '@/components/common/DriverDataFields'
import { EMPTY_VEHICLE } from '@/components/common/VehicleFields'
import { API_MODE, ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import { errorMessage } from '@/shared/api/errors'
import type { CompanySignupInput, CompanySignupResult, CompanySignupType, SignupInput, SignupType } from '@/shared/api/types'
import { homePath, useSessionRedirect } from '@/shared/auth/session'
import { useTurnstile } from '@/shared/auth/turnstile'
import { companySignupErrors, companySignupRequest, signupErrorGroup } from '@/shared/lib/signup'
import { toast, useAction } from '@/shared/ui/feedback'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Car, Megaphone } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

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
    next: 'Depois de entrar, envie o cartão de cidadão em Dados. A Via Media confere os dados e ativa a conta. Com o certificado de matrícula aprovado, o carro passa a receber campanhas.',
  },
  {
    type: 'AGENCY',
    icon: Megaphone,
    title: 'Empresa de publicidade ou marca',
    text: 'Lança campanhas: para as marcas clientes ou, com contrato direto, para a própria marca.',
    next: 'Depois de entrar, envie o IBAN e os documentos em Dados da empresa. A Via Media confere os dados e ativa a conta. As marcas clientes são cadastradas por si, em Clientes.',
  },
]

/** O motorista independente regista-se na app (T-00.03): com a API real, a web só cadastra empresas. */
export const visibleOptions = (mode: string) => OPTIONS.filter((o) => mode !== 'http' || o.type !== 'INDEPENDENT')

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

export const EMPTY: Omit<SignupInput, 'type'> = {
  ...EMPTY_DRIVER_DATA,
  companyName: '',
  companyEmail: '',
  address: '',
  postalCode: '',
  directBrand: false,
  iban: '',
  ibanProofName: '',
  vehicle: EMPTY_VEHICLE,
  password: '',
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
  return { setType, option, options: visibleOptions(API_MODE), checking, home }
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
      if (trackId) endpoints.trackSignup({ id: trackId, type, step: 'ERROR', errorGroup: signupErrorGroup(fields) }).catch(() => null)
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

/** Estado e ações do cadastro do motorista independente (T-00.03: por agora só no modo de demonstração). */
export function useIndependentSignupForm() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [f, setF] = useState<Omit<SignupInput, 'type'>>(EMPTY)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const track = useSignupTrack('INDEPENDENT')
  const create = useAction(async () => endpoints.signupIndependent({ ...f, type: 'INDEPENDENT', trackId: await track.id() }), {
    success: 'Conta criada: falta a validação da Via Media',
    onSuccess: (me) => {
      qc.clear()
      qc.setQueryData(qk.me, me)
      navigate(homePath(me), { replace: true })
    },
  })
  const submit = () =>
    create.mutate(undefined, {
      onError: (e) => {
        const fields = e instanceof ApiError ? e.fieldErrors : {}
        setErrors(fields)
        track.error(Object.keys(fields))
      },
    })
  const fillExample = async () => {
    try {
      const example = await endpoints.signupExample('INDEPENDENT')
      setF((x) => ({ ...example, directBrand: false, password: x.password }))
      setErrors({})
    } catch (e) {
      toast.fromError(e)
    }
  }
  const put = (k: 'iban') => (v: string) => setF((x) => ({ ...x, [k]: v }))
  const person = { name: f.name, email: f.email, phone: f.phone, nif: f.nif, vatRegime: f.vatRegime }
  return { f, setF, errors, setErrors, create, submit, fillExample, put, person }
}
