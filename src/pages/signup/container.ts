import { EMPTY_DRIVER_DATA } from '@/components/common/DriverDataFields'
import { EMPTY_VEHICLE } from '@/components/common/VehicleFields'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { SignupInput, SignupType } from '@/shared/api/types'
import { homePath } from '@/shared/auth/session'
import { toast, useAction } from '@/shared/ui/feedback'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Car, Megaphone } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

export const OPTIONS: { type: SignupType; icon: typeof Car; title: string; text: string; next: string }[] = [
  {
    type: 'FLEET',
    icon: Building2,
    title: 'Frota',
    text: 'Empresa com vários carros: regista veículos e motoristas, e recebe os pagamentos.',
    next: 'Depois de entrar, envie a certidão permanente e a identificação do gerente em Empresa. A Via Media confere os dados e ativa a conta. Os motoristas entram com o link que a frota envia.',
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
    next: 'Depois de entrar, envie os documentos em Dados da empresa. A Via Media confere os dados e ativa a conta. As marcas clientes são cadastradas por si, em Clientes.',
  },
]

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

export function groupOf(fields: string[]) {
  const has = (...k: string[]) => fields.some((f) => k.includes(f))
  if (has('companyName', 'companyEmail', 'nif', 'address', 'postalCode')) return 'Dados da empresa'
  if (has('name', 'email', 'phone', 'vatRegime')) return 'Dados pessoais'
  if (has('plate', 'brand', 'model', 'year', 'bodyType', 'certificate', 'district', 'municipality')) return 'Veículo'
  if (has('iban', 'ibanProofName')) return 'IBAN e comprovativo'
  if (has('password')) return 'Senha'
  return 'Formulário'
}

/** Estado e ações de SignupPage. */
export function useSignupPage() {
  const [type, setType] = useState<SignupType | null>(null)
  const option = OPTIONS.find((o) => o.type === type)
  return { setType, option }
}

/** Estado e ações de SignupForm. */
export function useSignupForm({ option }: Pick<{ option: (typeof OPTIONS)[number]; onBack: () => void }, 'option'>) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { type } = option
  const isCompany = type !== 'INDEPENDENT'
  const [f, setF] = useState<Omit<SignupInput, 'type'>>({ ...EMPTY, planId: 'plan-profissional' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const plans = useQuery({ queryKey: ['plans'], queryFn: endpoints.plans, enabled: type === 'AGENCY' })
  const track = useRef<Promise<string | undefined> | null>(null)
  const funnelType = type === 'INSTALLER' ? null : type
  useEffect(() => {
    if (funnelType && !track.current)
      track.current = endpoints
        .trackSignup({ type: funnelType, step: 'STARTED' })
        .then((r) => r.id)
        .catch(() => undefined)
  }, [funnelType])
  const step = (body: { step: 'ERROR' | 'DONE'; errorGroup?: string; orgId?: string }) => {
    if (!funnelType) return
    void track.current?.then((id) => endpoints.trackSignup({ id, type: funnelType, ...body }).catch(() => null))
  }
  const create = useAction(() => endpoints.signup({ ...f, type }), {
    success: 'Conta criada: falta a validação da Via Media',
    onSuccess: (me) => {
      step({ step: 'DONE', orgId: me.orgId })
      qc.clear()
      qc.setQueryData(qk.me, me)
      navigate(homePath(me), { replace: true })
    },
  })
  const fillExample = async () => {
    try {
      const example = await endpoints.signupExample(type)
      setF((x) => ({ ...example, directBrand: x.directBrand, planId: x.planId, password: x.password }))
      setErrors({})
    } catch (e) {
      toast.fromError(e)
    }
  }
  const set = (k: 'companyName' | 'companyEmail' | 'address' | 'name' | 'email') => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }))
  const put = (k: 'nif' | 'iban' | 'phone' | 'postalCode') => (v: string) => setF((x) => ({ ...x, [k]: v }))
  const person = { name: f.name, email: f.email, phone: f.phone, nif: f.nif, vatRegime: f.vatRegime }
  return { type, isCompany, f, setF, errors, setErrors, plans, step, create, fillExample, set, put, person }
}
