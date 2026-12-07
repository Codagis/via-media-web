import { PasswordInput } from '@/components/auth/accountForms'
import { DriverDataFields } from '@/components/common/DriverDataFields'
import { VehicleFields } from '@/components/common/VehicleFields'
import { API_MODE, ApiError } from '@/shared/api/client'
import { money, PLAN_FEATURE } from '@/shared/lib/format'
import { IbanField, NifField, PhoneField, PostalCodeField } from '@/shared/ui/inputs'
import { Button, Card, Checkbox, Field, FileField, Input, Logo, Notice } from '@/shared/ui/kit'
import { ArrowLeft, Check, Sparkles } from 'lucide-react'
import { type ReactNode } from 'react'
import { Link } from 'react-router'
import { groupOf, OPTIONS, useSignupForm, useSignupPage } from './container'
import './style.css'

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Logo className="mb-8 h-9 w-auto" />
        {children}
      </div>
    </div>
  )
}

export default function SignupPage() {
  const { setType, option } = useSignupPage()
  if (option) return <SignupForm key={option.type} option={option} onBack={() => setType(null)} />
  return (
    <Shell>
      <Link to="/login" className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-electric">
        <ArrowLeft className="size-4" /> Voltar à entrada
      </Link>
      <h1 className="mt-3 text-[26px] font-bold text-navy">Simular um cadastro</h1>
      <p className="mt-1 mb-6 text-sm text-muted">
        Escolha o tipo de conta. As marcas clientes e os instaladores são cadastrados pela empresa de publicidade, e os motoristas de frota entram pelo link da
        frota.
      </p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {OPTIONS.map((o) => (
          <button
            key={o.type}
            onClick={() => setType(o.type)}
            className="group flex items-start gap-3 rounded-[14px] border border-line bg-white p-4 text-left transition-all hover:-translate-y-px hover:border-electric/50 hover:shadow-md"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-electric-50 text-electric group-hover:bg-electric group-hover:text-white">
              <o.icon className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-navy">{o.title}</span>
              <span className="mt-0.5 block text-[12px] leading-snug text-graphite/80">{o.text}</span>
            </span>
          </button>
        ))}
      </div>
    </Shell>
  )
}

function SignupForm({ option, onBack }: { option: (typeof OPTIONS)[number]; onBack: () => void }) {
  const { type, isCompany, f, setF, errors, setErrors, plans, step, create, fillExample, set, put, person } = useSignupForm({ option })
  // O funil do painel: regista que este registo começou, se parou com erros (e em que parte) e se terminou.
  const bank = (
    <>
      <IbanField label="IBAN" value={f.iban} onChange={put('iban')} error={errors.iban} required />
      <FileField
        label="Comprovativo bancário"
        value={f.ibanProofName}
        onChange={(ibanProofName) => setF((x) => ({ ...x, ibanProofName }))}
        error={errors.ibanProofName}
        required
      />
    </>
  )
  return (
    <Shell>
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-electric">
        <ArrowLeft className="size-4" /> Outro tipo de conta
      </button>
      <div className="mt-3 mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold text-navy">{option.title}</h1>
          <p className="mt-1 text-sm text-muted">{option.text}</p>
        </div>
        {API_MODE === 'mock' && (
          <Button variant="secondary" icon={<Sparkles className="size-4" />} onClick={fillExample}>
            Preencher com dados de exemplo
          </Button>
        )}
      </div>
      <div className="space-y-4">
        {type === 'AGENCY' && (
          <Card className="p-5">
            <Checkbox
              checked={f.directBrand}
              onChange={(directBrand) => setF((x) => ({ ...x, directBrand }))}
              label="Sou uma marca e vou lançar as minhas próprias campanhas"
              description="Sem passar por uma empresa de publicidade. Por exemplo, um contrato direto com a Via Media."
            />
          </Card>
        )}
        {isCompany ? (
          <>
            <Card className="p-5">
              <h2 className="mb-4 text-[15px] font-bold">Empresa</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={f.directBrand ? 'Nome da marca' : 'Nome da empresa'} error={errors.companyName} className="sm:col-span-2" required>
                  <Input value={f.companyName} onChange={set('companyName')} />
                </Field>
                <NifField label="NIF" value={f.nif} onChange={put('nif')} error={errors.nif} required />
                <Field label="E-mail da empresa" error={errors.companyEmail} required>
                  <Input type="email" value={f.companyEmail} onChange={set('companyEmail')} />
                </Field>
                <Field label="Morada" error={errors.address} required>
                  <Input value={f.address} onChange={set('address')} />
                </Field>
                <PostalCodeField label="Código postal" value={f.postalCode} onChange={put('postalCode')} error={errors.postalCode} required />
                {bank}
              </div>
            </Card>
            <Card className="p-5">
              <h2 className="mb-4 text-[15px] font-bold">Responsável (gerente)</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome" error={errors.name} className="sm:col-span-2" required>
                  <Input value={f.name} onChange={set('name')} autoComplete="name" />
                </Field>
                <Field label="E-mail" error={errors.email} required>
                  <Input type="email" value={f.email} onChange={set('email')} autoComplete="email" />
                </Field>
                <PhoneField label="Telefone" value={f.phone} onChange={put('phone')} error={errors.phone} required />
              </div>
            </Card>
          </>
        ) : (
          <Card className="p-5">
            <h2 className="mb-4 text-[15px] font-bold">Os seus dados</h2>
            <DriverDataFields value={person} onChange={(p) => setF((x) => ({ ...x, ...p }))} errors={errors} showNif />
            <div className="mt-4 grid gap-4 sm:grid-cols-2">{bank}</div>
          </Card>
        )}
        {type === 'INDEPENDENT' && (
          <Card className="p-5">
            <h2 className="mb-4 text-[15px] font-bold">O seu veículo</h2>
            <VehicleFields value={f.vehicle} onChange={(vehicle) => setF((x) => ({ ...x, vehicle }))} errors={errors} />
          </Card>
        )}
        {type === 'AGENCY' && plans.data && (
          <Card className="p-5">
            <h2 className="text-[15px] font-bold">Plano</h2>
            <p className="mt-1 mb-4 text-[13px] text-muted">A Via Media cobra por cada carro ativo nas suas campanhas, por mês. Pode mudar de plano depois.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {plans.data.map((p) => {
                const on = f.planId === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setF((x) => ({ ...x, planId: p.id }))}
                    className={`flex flex-col items-start justify-start rounded-[12px] border p-4 text-left transition-colors ${on ? 'border-electric bg-electric-50/60 ring-2 ring-electric/20' : 'border-line bg-white hover:border-electric/40'}`}
                  >
                    <span className="block text-[15px] font-bold text-navy">{p.name}</span>
                    <span className="tabular block text-[18px] font-bold text-electric">
                      {money(p.pricePerVehicle)}
                      <span className="ml-1 text-[12px] font-medium text-muted">por carro / mês</span>
                    </span>
                    <span className="mt-2 block space-y-1">
                      {p.features.map((k) => (
                        <span key={k} className="flex items-start gap-1.5 text-[12px] text-graphite">
                          <Check className="mt-0.5 size-3 shrink-0 text-ok" />
                          {PLAN_FEATURE[k].label}
                        </span>
                      ))}
                    </span>
                  </button>
                )
              })}
            </div>
            {errors.planId && <p className="mt-2 text-[12px] text-bad">{errors.planId}</p>}
          </Card>
        )}
        <Card className="p-5">
          <h2 className="mb-4 text-[15px] font-bold">Acesso</h2>
          <Field
            label="Senha"
            hint="Pelo menos 10 caracteres, com letras e números. Entra com o e-mail do responsável e esta senha."
            error={errors.password}
            required
          >
            <PasswordInput
              value={f.password}
              autoComplete="new-password"
              onChange={(password) => {
                setF((x) => ({ ...x, password }))
                setErrors(({ password: _, ...rest }) => rest)
              }}
            />
          </Field>
        </Card>
        <Notice tone="blue">{option.next}</Notice>
        <Button
          block
          size="lg"
          loading={create.isPending}
          onClick={() =>
            create.mutate(undefined, {
              onError: (e) => {
                const fields = e instanceof ApiError ? e.fieldErrors : {}
                setErrors(fields)
                step({ step: 'ERROR', errorGroup: groupOf(Object.keys(fields)) })
              },
            })
          }
        >
          Criar conta e entrar
        </Button>
      </div>
    </Shell>
  )
}
