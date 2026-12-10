import { VatRegimeField } from '@/components/common/DriverDataFields'
import { API_MODE } from '@/shared/api/client'
import type { CompanySignupType } from '@/shared/api/types'
import { CATEGORY, money, PLAN_FEATURE } from '@/shared/lib/format'
import { onlyDigits } from '@/shared/lib/fields'
import { brandsIn, MAX_CAR_AGE, modelsIn } from '@/shared/lib/vehicleList'
import { ComboBox, DistrictMunicipalityFields, IbanField, NifField, PhoneField, PlateField, PostalCodeField } from '@/shared/ui/inputs'
import { Badge, Button, Card, Checkbox, ErrorBox, Field, Input, Loading, Logo, Notice, Textarea } from '@/shared/ui/kit'
import { ArrowLeft, Check, CircleAlert, MailCheck, RotateCw, Sparkles } from 'lucide-react'
import { type ReactNode } from 'react'
import { Link, Navigate } from 'react-router'
import { isCompanyType, type SignupOption, useCompanySignupForm, useIndependentSignupForm, useSignupPage } from './container'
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
  const { setType, option, options, checking, home } = useSignupPage()
  if (home) return <Navigate to={home} replace />
  if (checking)
    return (
      <Shell>
        <Loading label="A validar sessão…" />
      </Shell>
    )
  if (option && isCompanyType(option.type)) return <CompanySignupForm key={option.type} option={option} type={option.type} onBack={() => setType(null)} />
  if (option) return <IndependentSignupForm option={option} onBack={() => setType(null)} />
  return (
    <Shell>
      <Link to="/login" className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-electric">
        <ArrowLeft className="size-4" /> Voltar à entrada
      </Link>
      <h1 className="mt-3 text-[26px] font-bold text-navy">Criar conta</h1>
      <p className="mt-1 mb-6 text-sm text-muted">
        Escolha o tipo de conta. As marcas clientes e os instaladores são cadastrados pela empresa de publicidade, e os motoristas de frota entram pelo link da
        frota.
      </p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {options.map((o) => (
          <button
            key={o.type}
            type="button"
            onClick={() => setType(o.type)}
            className="group flex items-start gap-3 rounded-[14px] border border-line bg-white p-4 text-left transition-all hover:-translate-y-px hover:border-electric/50 hover:shadow-md focus-visible:ring-3 focus-visible:ring-electric/30 focus-visible:outline-none"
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

function FormHeader({ option, onBack, onExample }: { option: SignupOption; onBack: () => void; onExample: () => void }) {
  return (
    <>
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-electric">
        <ArrowLeft className="size-4" /> Outro tipo de conta
      </button>
      <div className="mt-3 mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold text-navy">{option.title}</h1>
          <p className="mt-1 text-sm text-muted">{option.text}</p>
        </div>
        {API_MODE === 'mock' && (
          <Button variant="secondary" icon={<Sparkles className="size-4" />} onClick={onExample}>
            Preencher com dados de exemplo
          </Button>
        )}
      </div>
    </>
  )
}

/** Cadastro de agência, marca direta ou frota (T-00.02): sem senha (define-se no e-mail de ativação). */
function CompanySignupForm({ option, type, onBack }: { option: SignupOption; type: CompanySignupType; onBack: () => void }) {
  const { f, errors, formError, done, plans, plansStatus, turnstile, create, submit, put, text, place, fillExample, blocked, focus } =
    useCompanySignupForm(type)
  if (done)
    return (
      <Shell>
        <Card className="p-6 sm:p-8">
          <span className="grid size-12 place-items-center rounded-xl bg-ok-50 text-ok">
            <MailCheck className="size-6" />
          </span>
          <h1 ref={focus} tabIndex={-1} className="mt-4 text-[24px] font-bold text-navy focus:outline-none">
            Conta criada: confirme o seu e-mail
          </h1>
          <p className="mt-2 text-sm text-graphite">
            Enviámos um e-mail para <strong className="text-navy">{done.activationEmail}</strong>. Abra o link para confirmar o e-mail e definir a senha.
            Depois, entre com esse e-mail e a senha nova.
          </p>
          <Notice tone="amber" className="mt-4" title="À espera da validação da Via Media">
            Até a conta ser validada, pode completar os dados e enviar documentos, mas ainda não publica campanhas nem reserva vagas.
          </Notice>
          <Notice tone="blue" className="mt-3">
            {option.next}
          </Notice>
          <p className="mt-4 text-[13px] text-muted">Não recebeu o e-mail? Veja a pasta de spam ou peça à Via Media para o reenviar.</p>
          <Link
            to="/login"
            className="mt-5 inline-flex h-11 items-center justify-center rounded-[10px] bg-electric px-5 text-sm font-semibold text-white hover:bg-royal focus-visible:ring-3 focus-visible:ring-electric/30 focus-visible:outline-none"
          >
            Ir para a entrada
          </Link>
        </Card>
      </Shell>
    )
  return (
    <Shell>
      <FormHeader option={option} onBack={onBack} onExample={fillExample} />
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {type === 'AGENCY' && (
          <Card className="p-5">
            <Checkbox
              checked={f.directBrand}
              onChange={(v) => put('directBrand', v)}
              label="Sou uma marca e vou lançar as minhas próprias campanhas"
              description="Sem passar por uma empresa de publicidade. Por exemplo, um contrato direto com a Via Media."
            />
            {errors.directBrand && <p className="mt-2 text-[12px] font-medium text-bad">{errors.directBrand}</p>}
          </Card>
        )}
        <Card className="p-5">
          <h2 className="mb-4 text-[15px] font-bold">Empresa</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={f.directBrand ? 'Nome da marca' : 'Nome da empresa'} error={errors.companyName} className="sm:col-span-2" required>
              <Input value={f.companyName} onChange={text('companyName')} maxLength={200} autoComplete="organization" aria-invalid={!!errors.companyName} />
            </Field>
            <NifField label="NIF" value={f.nif} onChange={(v) => put('nif', v)} error={errors.nif} required />
            <Field label="E-mail da empresa" error={errors.companyEmail} required>
              <Input type="email" value={f.companyEmail} onChange={text('companyEmail')} maxLength={254} aria-invalid={!!errors.companyEmail} />
            </Field>
            <Field label="Morada" error={errors.address} required>
              <Input value={f.address} onChange={text('address')} maxLength={300} autoComplete="street-address" aria-invalid={!!errors.address} />
            </Field>
            <PostalCodeField label="Código postal" value={f.postalCode} onChange={(v) => put('postalCode', v)} error={errors.postalCode} required />
            <DistrictMunicipalityFields
              district={f.district}
              municipality={f.municipality}
              onChange={place}
              errors={{ district: errors.district, municipality: errors.municipality }}
              required
            />
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="text-[15px] font-bold">Responsável (gerente)</h2>
          <p className="mt-1 mb-4 text-[13px] text-muted">É quem entra na conta: recebe o e-mail para confirmar o endereço e definir a senha.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome" error={errors.name} className="sm:col-span-2" required>
              <Input value={f.name} onChange={text('name')} maxLength={150} autoComplete="name" aria-invalid={!!errors.name} />
            </Field>
            <Field label="E-mail" error={errors.email} required>
              <Input type="email" value={f.email} onChange={text('email')} maxLength={254} autoComplete="email" aria-invalid={!!errors.email} />
            </Field>
            <PhoneField label="Telefone" value={f.phone} onChange={(v) => put('phone', v)} error={errors.phone} required />
          </div>
        </Card>
        {type === 'AGENCY' && (
          <Card className="p-5">
            <h2 id="signup-plan" className="text-[15px] font-bold">
              Plano <span className="text-bad">*</span>
            </h2>
            <p className="mt-1 mb-4 text-[13px] text-muted">
              A Via Media cobra por cada carro ativo nas suas campanhas, por mês, sem IVA. Pode mudar de plano depois.
            </p>
            {plansStatus === 'loading' && <Loading label="A carregar os planos…" />}
            {plansStatus === 'error' && (
              <div className="space-y-3">
                <ErrorBox error={plans.error} />
                <Button variant="secondary" icon={<RotateCw className="size-4" />} onClick={() => void plans.refetch()} loading={plans.isFetching}>
                  Tentar de novo
                </Button>
              </div>
            )}
            {plansStatus === 'empty' && (
              <Notice tone="amber" title="Ainda não há planos para escolher">
                Sem plano, a conta de empresa de publicidade não pode ser criada. Tente mais tarde ou contacte a Via Media.
              </Notice>
            )}
            {plansStatus === 'ready' && (
              <div role="radiogroup" aria-labelledby="signup-plan" className="grid gap-3 sm:grid-cols-3">
                {plans.data!.map((p) => {
                  const on = f.planId === p.id
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => put('planId', p.id)}
                      className={`flex flex-col items-start justify-start rounded-[12px] border p-4 text-left transition-colors focus-visible:ring-3 focus-visible:ring-electric/30 focus-visible:outline-none ${on ? 'border-electric bg-electric-50/60 ring-2 ring-electric/20' : 'border-line bg-white hover:border-electric/40'}`}
                    >
                      <span className="block text-[15px] font-bold text-navy">{p.name}</span>
                      <span className="tabular block text-[18px] font-bold text-electric">
                        {money(p.pricePerVehicle)}
                        <span className="ml-1 text-[12px] font-medium text-muted">por carro / mês</span>
                      </span>
                      {p.description && <span className="mt-1 block text-[12px] text-muted">{p.description}</span>}
                      <span className="mt-2 block space-y-1">
                        {p.features.map((k) => (
                          <span key={k} className="flex items-start gap-1.5 text-[12px] text-graphite">
                            <Check className="mt-0.5 size-3 shrink-0 text-ok" />
                            {PLAN_FEATURE[k]?.label ?? k}
                          </span>
                        ))}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
            {errors.planId && <p className="mt-2 text-[12px] font-medium text-bad">{errors.planId}</p>}
          </Card>
        )}
        <Card className="p-5">
          <h2 className="mb-3 text-[15px] font-bold">Termos</h2>
          <Checkbox
            checked={f.acceptedTerms}
            onChange={(v) => put('acceptedTerms', v)}
            label="Li e aceito os termos de uso e a política de privacidade da Via Media"
            description="Guardamos a versão que aceitou, com a data e a hora."
          />
          {errors.acceptedTerms && <p className="mt-2 text-[12px] font-medium text-bad">{errors.acceptedTerms}</p>}
          {turnstile.enabled && (
            <div className="mt-4">
              <div ref={turnstile.ref} />
              {turnstile.failed && (
                <p className="mt-2 text-[12px] font-medium text-bad">Não foi possível carregar a verificação anti-bot. Recarregue a página.</p>
              )}
              {errors.captchaToken && <p className="mt-2 text-[12px] font-medium text-bad">{errors.captchaToken}</p>}
            </div>
          )}
        </Card>
        <Notice tone="blue">
          Depois de criar a conta, o responsável recebe um e-mail para confirmar o endereço e definir a senha. A conta fica à espera da validação da Via Media.
        </Notice>
        {formError && (
          <div role="alert" className="flex items-start gap-2 rounded-[10px] border border-bad/20 bg-bad-50 px-4 py-3 text-sm text-bad">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}
        <Button type="submit" block size="lg" loading={create.isPending} disabled={blocked}>
          Criar conta
        </Button>
      </form>
    </Shell>
  )
}

/** Motorista independente (T-00.03): ainda com a senha no formulário, só no modo de demonstração. */
/** Cadastro do motorista independente (T-00.03): sem senha nem ficheiros (vão depois de entrar). */
function IndependentSignupForm({ option, onBack }: { option: SignupOption; onBack: () => void }) {
  const h = useIndependentSignupForm()
  const { f, errors, formError, done, catalog, bodyTypes, listsStatus, turnstile, create, submit, put, putVehicle, fillExample, focus } = h
  const v = f.vehicle
  if (done)
    return (
      <Shell>
        <Card className="p-6 sm:p-8">
          <span className="grid size-12 place-items-center rounded-xl bg-ok-50 text-ok">
            <MailCheck className="size-6" />
          </span>
          <h1 ref={focus} tabIndex={-1} className="mt-4 text-[24px] font-bold text-navy focus:outline-none">
            Conta criada: confirme o seu e-mail
          </h1>
          <p className="mt-2 text-sm text-graphite">
            Enviámos um e-mail para <strong className="text-navy">{done.activationEmail}</strong>. Abra o link para confirmar o e-mail e definir a senha.
            Depois, entre com esse e-mail e a senha nova.
          </p>
          <Notice tone="amber" className="mt-4" title="À espera da validação da Via Media">
            A conta, o IBAN e o veículo ficam pendentes até a Via Media os validar. Até lá, ainda não recebe campanhas.
          </Notice>
          {done.modelRequestId && (
            <Notice tone="blue" className="mt-3" title="Pedido de inclusão do carro enviado">
              O seu carro não está na lista: a Via Media vai incluí-lo com as categorias certas ou explicar porque não pode.
            </Notice>
          )}
          <Notice tone="blue" className="mt-3" title="Depois de entrar">
            {option.next}
          </Notice>
          <p className="mt-4 text-[13px] text-muted">Não recebeu o e-mail? Veja a pasta de spam ou peça à Via Media para o reenviar.</p>
          <Link
            to="/login"
            className="mt-5 inline-flex h-11 items-center justify-center rounded-[10px] bg-electric px-5 text-sm font-semibold text-white hover:bg-royal focus-visible:ring-3 focus-visible:ring-electric/30 focus-visible:outline-none"
          >
            Ir para a entrada
          </Link>
        </Card>
      </Shell>
    )
  const lists = (
    <div className="space-y-3">
      {listsStatus === 'loading' && <Loading label="A carregar as listas do veículo…" />}
      {listsStatus === 'error' && (
        <>
          <ErrorBox error={catalog.error ?? bodyTypes.error} />
          <Button
            variant="secondary"
            icon={<RotateCw className="size-4" />}
            loading={catalog.isFetching || bodyTypes.isFetching}
            onClick={() => {
              if (catalog.isError) void catalog.refetch()
              if (bodyTypes.isError) void bodyTypes.refetch()
            }}
          >
            Tentar de novo
          </Button>
        </>
      )}
      {listsStatus === 'empty' && (
        <Notice tone="amber" title="Ainda não há carros na lista">
          Sem a lista de marcas e modelos ou de tipos de carroçaria, o veículo não pode ser registado. Tente mais tarde ou contacte a Via Media.
        </Notice>
      )}
    </div>
  )
  return (
    <Shell>
      <FormHeader option={option} onBack={onBack} onExample={fillExample} />
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Card className="p-5">
          <h2 className="text-[15px] font-bold">Os seus dados</h2>
          <p className="mt-1 mb-4 text-[13px] text-muted">O e-mail é o seu acesso: recebe nele o link para o confirmar e definir a senha.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome completo" error={errors.name} className="sm:col-span-2" required>
              <Input value={f.name} onChange={(e) => put('name', e.target.value)} maxLength={150} autoComplete="name" aria-invalid={!!errors.name} />
            </Field>
            <Field label="E-mail" error={errors.email} required>
              <Input
                type="email"
                value={f.email}
                onChange={(e) => put('email', e.target.value)}
                maxLength={254}
                autoComplete="email"
                aria-invalid={!!errors.email}
              />
            </Field>
            <PhoneField label="Telefone" value={f.phone} onChange={(x) => put('phone', x)} error={errors.phone} required />
            <NifField label="NIF" hint="O seu NIF pessoal (começa por 1, 2 ou 3)." value={f.nif} onChange={(x) => put('nif', x)} error={errors.nif} required />
            <IbanField
              label="IBAN"
              hint="Onde recebe os pagamentos. O comprovativo bancário envia-se depois de entrar."
              value={f.iban}
              onChange={(x) => put('iban', x)}
              error={errors.iban}
              required
            />
            <VatRegimeField value={f.vatRegime} onChange={(x) => put('vatRegime', x)} error={errors.vatRegime} />
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="text-[15px] font-bold">O seu veículo</h2>
          <p className="mt-1 mb-4 text-[13px] text-muted">Aceitamos carros até {MAX_CAR_AGE} anos. O certificado de matrícula envia-se depois de entrar.</p>
          {listsStatus !== 'ready' ? (
            lists
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <PlateField label="Matrícula" value={v.plate} onChange={(plate) => putVehicle({ plate })} error={errors['vehicle.plate']} required />
              <Field label="Tipo de carroçaria" error={errors['vehicle.bodyType']} required>
                <ComboBox
                  selectOnly
                  allowEmpty={false}
                  value={v.bodyType}
                  onChange={(bodyType) => putVehicle({ bodyType })}
                  options={bodyTypes.data!.map((b) => ({ value: b.code, label: b.label }))}
                  placeholder="Escolha o tipo"
                  invalid={!!errors['vehicle.bodyType']}
                />
              </Field>
              {h.manual ? (
                <>
                  <Field label="Marca" error={errors['vehicle.brand']} required>
                    <Input value={v.brand} onChange={(e) => putVehicle({ brand: e.target.value })} maxLength={60} aria-invalid={!!errors['vehicle.brand']} />
                  </Field>
                  <Field label="Modelo" error={errors['vehicle.model']} required>
                    <Input value={v.model} onChange={(e) => putVehicle({ model: e.target.value })} maxLength={80} aria-invalid={!!errors['vehicle.model']} />
                  </Field>
                </>
              ) : (
                <>
                  <Field label="Marca" error={errors['vehicle.brand']} required>
                    <ComboBox
                      value={v.brand}
                      onChange={(brand) => putVehicle({ brand, model: '' })}
                      options={brandsIn(catalog.data)}
                      placeholder="Escreva ou escolha a marca"
                      invalid={!!errors['vehicle.brand']}
                    />
                  </Field>
                  <Field label="Modelo" error={errors['vehicle.model']} required>
                    <ComboBox
                      value={v.model}
                      onChange={(model) => putVehicle({ model })}
                      options={modelsIn(catalog.data, v.brand)}
                      disabled={!v.brand}
                      placeholder={v.brand ? 'Escreva ou escolha o modelo' : 'Escolha primeiro a marca'}
                      invalid={!!errors['vehicle.model']}
                    />
                  </Field>
                </>
              )}
              <div className="-mt-1 sm:col-span-2">
                <Checkbox
                  checked={h.manual}
                  onChange={h.toggleManual}
                  label="O meu carro não está na lista"
                  description="Escreva a marca e o modelo: o cadastro segue na mesma e a Via Media decide se o inclui."
                />
              </div>
              {h.manual && (
                <Field label="Observações para a Via Media (opcional)" error={errors['vehicle.modelRequestNote']} className="sm:col-span-2">
                  <Textarea
                    value={v.modelRequestNote ?? ''}
                    onChange={(e) => putVehicle({ modelRequestNote: e.target.value })}
                    maxLength={500}
                    placeholder="Ex.: versão elétrica, 7 lugares"
                  />
                </Field>
              )}
              <Field label="Ano de fabrico" error={errors['vehicle.manufactureYear']} required>
                <Input
                  inputMode="numeric"
                  maxLength={4}
                  value={v.manufactureYear || ''}
                  onChange={(e) => putVehicle({ manufactureYear: Number(onlyDigits(e.target.value, 4)) })}
                  placeholder="Ex.: 2021"
                  aria-invalid={!!errors['vehicle.manufactureYear']}
                />
              </Field>
              <div>
                <p className="mb-1.5 text-[13px] font-semibold text-graphite">O carro faz</p>
                {h.categories.length ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {h.categories.map((c) => (
                      <Badge key={c} tone="blue">
                        {CATEGORY[c].label}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="pt-1 text-[12px] text-muted">
                    {h.outOfList
                      ? 'A Via Media define as categorias quando incluir o carro na lista.'
                      : h.entry && v.manufactureYear
                        ? 'Com este ano, o carro ainda não faz nenhuma categoria.'
                        : 'Aparece ao escolher a marca, o modelo e o ano.'}
                  </p>
                )}
              </div>
              <DistrictMunicipalityFields
                district={v.district}
                municipality={v.municipality}
                onChange={(district, municipality) => putVehicle({ district, municipality })}
                errors={{ district: errors['vehicle.district'], municipality: errors['vehicle.municipality'] }}
                districtHint="Onde o carro circula: é o que cruza com as campanhas."
                required
              />
              <Field label="Zona habitual (opcional)" error={errors['vehicle.habitualZone']} className="sm:col-span-2">
                <Input
                  value={v.habitualZone ?? ''}
                  onChange={(e) => putVehicle({ habitualZone: e.target.value })}
                  maxLength={150}
                  placeholder="Ex.: Sintra e Cascais"
                />
              </Field>
            </div>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 text-[15px] font-bold">Termos</h2>
          <Checkbox
            checked={f.acceptedTerms}
            onChange={(x) => put('acceptedTerms', x)}
            label="Li e aceito os termos de uso e a política de privacidade da Via Media"
            description="Guardamos a versão que aceitou, com a data e a hora."
          />
          {errors.acceptedTerms && <p className="mt-2 text-[12px] font-medium text-bad">{errors.acceptedTerms}</p>}
          {turnstile.enabled && (
            <div className="mt-4">
              <div ref={turnstile.ref} />
              {turnstile.failed && (
                <p className="mt-2 text-[12px] font-medium text-bad">Não foi possível carregar a verificação anti-bot. Recarregue a página.</p>
              )}
              {errors.captchaToken && <p className="mt-2 text-[12px] font-medium text-bad">{errors.captchaToken}</p>}
            </div>
          )}
        </Card>
        <Notice tone="blue">{option.next}</Notice>
        {formError && (
          <div role="alert" className="flex items-start gap-2 rounded-[10px] border border-bad/20 bg-bad-50 px-4 py-3 text-sm text-bad">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}
        <Button type="submit" block size="lg" loading={create.isPending} disabled={listsStatus !== 'ready'}>
          Criar conta
        </Button>
      </form>
    </Shell>
  )
}
