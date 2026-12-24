import type { CampaignDetail, CampaignZone, Category } from '@/shared/api/types'
import { VAT_RATE } from '@/shared/lib/fields'
import {
  APPLICATION,
  APPLICATION_OPTIONS,
  AUDIENCE,
  CATEGORIES,
  CATEGORY,
  DAMAGE_POLICY,
  DISTRICTS,
  hasExterior,
  INTERIOR_ITEMS,
  money,
  MUNICIPALITIES,
  VINYL_SIZE,
  zoneLabel,
} from '@/shared/lib/format'
import { Choice, ComboBox } from '@/shared/ui/inputs'
import {
  BrandLogo,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  cn,
  ErrorBox,
  Field,
  Input,
  Loading,
  Modal,
  Notice,
  PageHeader,
  Textarea,
} from '@/shared/ui/kit'
import { Calculator, FileSignature, Lock, Plus, Send, X } from 'lucide-react'
import { Controller } from 'react-hook-form'
import { Link } from 'react-router'
import { MONTH_DAYS, useCampaignForm, useCampaignFormPage, useZoneCouncils, useZonePicker, useZoneQty } from './container'
import './style.css'

function ZoneQty({ zone, onChange }: { zone: CampaignZone; onChange: (n: number) => void }) {
  const { text, setText } = useZoneQty({ zone })
  return (
    <Input
      inputMode="numeric"
      aria-label={`Carros em ${zoneLabel(zone)}`}
      className="tabular h-9 w-20 shrink-0 text-right"
      value={text}
      onChange={(e) => {
        const v = e.target.value.replace(/\D/g, '').slice(0, 5)
        setText(v)
        if (Number(v) >= 1) onChange(Number(v))
      }}
      onBlur={() => setText(String(zone.vehicles))}
    />
  )
}

function ZoneCouncils({ zone, onChange }: { zone: CampaignZone; onChange: (excluded: string[]) => void }) {
  const { all, excluded, kept } = useZoneCouncils({ zone })
  return (
    <div className="mt-2 space-y-2 rounded-[10px] bg-surface p-2.5">
      <p className="text-[12px] text-muted">
        {excluded.length ? `${kept.length} de ${all.length} concelhos.` : `Todos os ${all.length} concelhos.`} Clique no × para tirar um concelho.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {kept.map((m) => (
          <span
            key={m}
            className="inline-flex items-center gap-1 rounded-full border border-electric/30 bg-white py-0.5 pr-1 pl-2.5 text-[12px] font-semibold text-navy"
          >
            {m}
            <button
              type="button"
              aria-label={`Tirar ${m}`}
              disabled={kept.length === 1}
              className="rounded-full p-0.5 text-muted hover:bg-bad-50 hover:text-bad disabled:opacity-40"
              onClick={() => onChange([...excluded, m])}
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>
      {excluded.length > 0 && (
        <p className="text-[12px] text-muted">
          Tirados (clique para repor):{' '}
          {excluded.map((m, i) => (
            <span key={m}>
              {i > 0 && ', '}
              <button type="button" className="font-semibold text-electric hover:underline" onClick={() => onChange(excluded.filter((x) => x !== m))}>
                {m}
              </button>
            </span>
          ))}
          {' · '}
          <button type="button" className="font-semibold text-electric hover:underline" onClick={() => onChange([])}>
            repor todos
          </button>
        </p>
      )}
    </div>
  )
}

function ZonePicker({ value, onChange, error }: { value: CampaignZone[]; onChange: (zones: CampaignZone[]) => void; error?: string }) {
  const { district, setDistrict, municipality, setMunicipality, vehicles, setVehicles, invalid, setInvalid, national, total, add } = useZonePicker({
    value,
    onChange,
  })
  return (
    <div className="space-y-3">
      <Checkbox
        checked={national}
        onChange={(v) => {
          onChange(v ? [{ scope: 'NATIONAL', district: null, municipality: null, vehicles: total || 10 }] : [])
          setInvalid(undefined)
        }}
        label="Território nacional"
        description="A campanha aceita carros de todo o país."
      />
      {!national && (
        <div className="rounded-[12px] border border-line p-3">
          <p className="mb-3 text-[13px] text-graphite">
            <strong>Onde quer os carros?</strong> Adicione um ou mais locais, cada um com a sua quantidade: por exemplo, 50 no Porto e 100 em Lisboa. O total da
            campanha é a soma.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Distrito" error={invalid ?? (value.length ? undefined : error)} required>
              <ComboBox
                value={district}
                onChange={(d) => {
                  setDistrict(d)
                  setMunicipality('')
                  setInvalid(undefined)
                }}
                options={DISTRICTS}
                placeholder="Escreva ou escolha"
              />
            </Field>
            <Field label="Concelho (opcional)">
              <ComboBox
                value={municipality}
                onChange={setMunicipality}
                options={[{ value: '', label: 'O distrito inteiro' }, ...(MUNICIPALITIES[district] ?? []).map((m) => ({ value: m }))]}
                disabled={!district}
                placeholder={district ? 'O distrito inteiro' : 'Escolha primeiro o distrito'}
              />
            </Field>
            <Field label="Carros neste local" required>
              <Input
                inputMode="numeric"
                value={vehicles}
                onChange={(e) => setVehicles(e.target.value.replace(/\D/g, '').slice(0, 5))}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
              />
            </Field>
            <div className="flex items-end">
              <Button type="button" variant="secondary" block icon={<Plus className="size-4" />} onClick={add}>
                Adicionar este local
              </Button>
            </div>
          </div>
        </div>
      )}
      {value.length > 0 && error && <p className="text-[12px] font-semibold text-bad">{error}</p>}
      {value.length > 0 && (
        <ul className="divide-y divide-line rounded-[10px] border border-line">
          {value.map((z) => (
            <li key={`${z.district}|${z.municipality}`} className="px-3 py-2">
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1 text-sm font-semibold text-navy">
                  {zoneLabel(z)}
                  {/* Concelho com o mesmo nome do distrito (Bragança, Lisboa, Porto…): não repete o nome. */}
                  <span className="ml-1 font-normal text-muted">
                    {national
                      ? '(todos os distritos)'
                      : !z.municipality
                        ? z.excluded?.length
                          ? `(distrito, sem ${z.excluded.length} concelho${z.excluded.length === 1 ? '' : 's'})`
                          : '(distrito inteiro)'
                        : z.municipality === z.district
                          ? '(concelho)'
                          : `(${z.district})`}
                  </span>
                </span>
                <ZoneQty zone={z} onChange={(n) => onChange(value.map((x) => (x === z ? { ...x, vehicles: n } : x)))} />
                <span className="shrink-0 text-[12px] text-muted">carros</span>
                {!national && (
                  <button
                    type="button"
                    aria-label="Remover local"
                    className="rounded-full p-1 text-muted hover:bg-navy/5"
                    onClick={() => onChange(value.filter((x) => x !== z))}
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
              {!z.municipality && !national && (MUNICIPALITIES[z.district ?? '']?.length ?? 0) > 1 && (
                <ZoneCouncils
                  zone={z}
                  onChange={(excluded) => onChange(value.map((x) => (x === z ? { ...x, excluded: excluded.length ? excluded : undefined } : x)))}
                />
              )}
            </li>
          ))}
          <li className="flex justify-between px-3 py-2 text-[13px]">
            <span className="text-muted">Total da campanha</span>
            <span className="tabular font-bold text-navy">{total} veículos</span>
          </li>
        </ul>
      )}
    </div>
  )
}

export default function CampaignFormPage() {
  const { id, search, navigate, existing, revision, reload } = useCampaignFormPage()
  if (id && existing.isLoading) return <Loading />
  if (id && !existing.data)
    return (
      <div className="space-y-3">
        <ErrorBox error={existing.error} />
        <Button variant="secondary" loading={existing.isFetching} onClick={() => existing.refetch()}>
          Tentar de novo
        </Button>
      </div>
    )
  if (existing.data && existing.data.status !== 'DRAFT')
    return (
      <>
        <PageHeader back="/agency/campaigns" title={existing.data.title} />
        <Notice tone="neutral" title="Esta campanha já foi publicada">
          Os termos ficaram congelados e já não se alteram. Para mudar as condições, cancele a campanha e crie outra.{' '}
          <Link to={`/agency/campaigns/${existing.data.id}`} className="font-semibold text-electric">
            Ver a campanha
          </Link>
        </Notice>
      </>
    )
  return (
    <CampaignForm
      key={`${id ?? 'new'}-${revision}`}
      campaign={existing.data}
      initialDistrict={search.get('district')}
      initialCategory={search.get('category') as Category | null}
      onSaved={(c) => navigate(`/agency/campaigns/${c.id}/edit`, { replace: true })}
      onReload={reload}
    />
  )
}

function CampaignForm({
  campaign,
  initialDistrict,
  initialCategory,
  onSaved,
  onReload,
}: {
  campaign?: CampaignDetail
  initialDistrict: string | null
  initialCategory: Category | null
  onSaved: (c: CampaignDetail) => void
  onReload: () => void
}) {
  const {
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
  } = useCampaignForm({ campaign, initialDistrict, initialCategory, onSaved })
  const payingAgency = paymentBy === 'AGENCY'
  const terms = campaign ?? standards
  // A remoção começa como está nos padrões da empresa, mas cada campanha pode mudar.
  return (
    <>
      <PageHeader
        back="/agency/campaigns"
        title={campaign ? `Rascunho · ${campaign.title}` : 'Nova campanha'}
        subtitle="Indique o valor por mês em cada carro: a tabela de preços sugere um valor pela categoria, cidade, duração, aplicação e tamanho. Ao publicar, os termos ficam congelados num contrato com hash SHA-256."
      />
      <form onSubmit={onSubmit} className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Campanha" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              {directBrand ? (
                <Field label="Marca">
                  <Input value={me?.orgName ?? ''} disabled />
                </Field>
              ) : (
                <Field
                  label="Marca / anunciante"
                  error={errors.advertiserOrgId?.message}
                  hint={
                    clients.error ? (
                      <>
                        Não foi possível carregar os clientes.{' '}
                        <button type="button" className="font-semibold text-electric" onClick={() => clients.refetch()}>
                          Tentar de novo
                        </button>
                      </>
                    ) : (
                      <>
                        {clients.data?.content.length === 0 && 'Ainda não tem clientes. '}
                        <Link to="/agency/clients" className="font-semibold text-electric">
                          Cadastrar novo cliente
                        </Link>
                      </>
                    )
                  }
                  required
                >
                  <Controller
                    control={control}
                    name="advertiserOrgId"
                    render={({ field }) => (
                      <ComboBox
                        value={field.value ?? ''}
                        onChange={(v) => field.onChange(v || null)}
                        options={(clients.data?.content ?? []).map((c) => ({ value: c.id, label: c.name }))}
                        placeholder="Escreva ou escolha o cliente"
                      />
                    )}
                  />
                </Field>
              )}
              <Field label="Nome da campanha" error={errors.title?.message} required>
                <Input {...register('title')} placeholder="Ex.: Lançamento de inverno" />
              </Field>
              <Controller
                control={control}
                name="logoFileId"
                render={({ field }) => (
                  <div className="sm:col-span-2">
                    <Field
                      label="Logo da marca (opcional)"
                      error={errors.logoFileId?.message}
                      hint="Aparece no cartão da campanha. Até 5 MB. Sem logo, usa-se o da marca."
                    >
                      <div className="flex items-center gap-3">
                        <BrandLogo src={logo.srcOf(field.value)} name={brandName} className="size-14" />
                        <Input
                          type="file"
                          accept="image/*"
                          aria-label="Logo da marca"
                          className="min-w-0 flex-1"
                          disabled={logo.pick.isPending}
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            e.target.value = ''
                            if (file) logo.pick.mutate(file, { onSuccess: ({ id }) => field.onChange(id) })
                          }}
                        />
                        {field.value && (
                          <Button type="button" size="sm" variant="secondary" onClick={() => field.onChange(null)}>
                            Remover
                          </Button>
                        )}
                      </div>
                    </Field>
                  </div>
                )}
              />
              {paymentBy && (
                <Notice
                  tone="neutral"
                  className="sm:col-span-2"
                  title={payingAgency ? 'A sua empresa paga aos participantes' : 'A Via Media paga aos participantes'}
                >
                  {payingAgency
                    ? 'Vem do seu plano: as faturas-recibo chegam à sua área de Pagamentos.'
                    : 'Vem do seu plano: paga à Via Media o valor dos participantes de cada prestação, e a Via Media paga-lhes.'}
                </Notice>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Segmentação"
              subtitle="Categorias de referência da Uber; as frotas e os motoristas elegíveis recebem a campanha por notificação e e-mail."
            />
            <CardBody className="space-y-5">
              <Controller
                control={control}
                name="categories"
                render={({ field }) => (
                  <Field label="Categorias" error={errors.categories?.message} required>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {CATEGORIES.map((k) => {
                        // Sem a função de categorias no plano, só a Standard.
                        const locked = k !== 'STANDARD' && !svc.has('CATEGORIES')
                        return (
                          <button
                            type="button"
                            key={k}
                            disabled={locked}
                            onClick={() => field.onChange(toggle(field.value, k))}
                            className={cn(
                              'rounded-[10px] border p-3 text-left transition-colors',
                              locked
                                ? 'cursor-not-allowed border-line bg-surface opacity-60'
                                : field.value.includes(k)
                                  ? 'border-electric bg-electric-50'
                                  : 'border-line hover:border-electric/40',
                            )}
                          >
                            <span className="flex items-center gap-1.5 text-sm font-semibold">
                              {locked && <Lock className="size-3.5 text-muted" />}
                              {CATEGORY[k].label}
                            </span>
                            <span className="block text-[12px] text-muted">{locked ? 'Não incluída no seu plano' : CATEGORY[k].hint}</span>
                          </button>
                        )
                      })}
                    </div>
                    {!svc.has('CATEGORIES') && (
                      <p className="mt-1 text-[12px] text-muted">
                        O seu plano ({svc.plan?.name}) só inclui a categoria Standard.{' '}
                        <Link to="/agency/plan" className="font-semibold text-electric">
                          Ver os planos
                        </Link>
                      </p>
                    )}
                  </Field>
                )}
              />
              <Field
                label="Quem pode participar"
                hint="A marca pode querer só frotas, ou só motoristas independentes. Quem fica de fora não vê nem recebe a campanha."
              >
                <Controller
                  control={control}
                  name="audience"
                  render={({ field }) => (
                    <Choice
                      ariaLabel="Quem pode participar"
                      className="w-full flex-wrap [&>button]:flex-1"
                      value={field.value}
                      onChange={field.onChange}
                      options={(['ALL', 'FLEETS', 'INDEPENDENTS'] as const).map((value) => ({ value, label: AUDIENCE[value].short }))}
                    />
                  )}
                />
              </Field>
              <Controller
                control={control}
                name="zones"
                render={({ field }) => <ZonePicker value={field.value} onChange={field.onChange} error={errors.zones?.message} />}
              />
              <Field label="Quilometragem mínima (opcional)" hint="km por dia" error={errors.minDailyKm?.message} className="sm:max-w-xs">
                <Input type="number" min={1} {...register('minDailyKm')} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Valor e pagamento" subtitle="O valor é por carro e por mês, sem IVA." />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Valor por mês em cada carro (€)"
                error={errors.monthlyAmount?.message}
                hint={
                  <>
                    Ao valor indicado ainda acresce o IVA (23%): {money(monthly)} + IVA = {money(Math.round(monthly * (1 + VAT_RATE) * 100) / 100)}.
                    {quote.data && (
                      <>
                        {' '}
                        Sugestão da tabela de preços: {money(quote.data.suggestedMonthly, 0)}.{' '}
                        <button
                          type="button"
                          className="font-semibold text-electric"
                          onClick={() => setValue('monthlyAmount', quote.data!.suggestedMonthly, { shouldDirty: true, shouldValidate: true })}
                        >
                          Usar a sugestão
                        </button>
                      </>
                    )}
                  </>
                }
                required
              >
                <Input inputMode="decimal" {...register('monthlyAmount')} />
              </Field>
              <Field
                label="Quando se paga"
                hint="Os participantes enviam a fatura-recibo a partir desta data, e são pagos em até 5 dias úteis."
                className="sm:col-span-2"
              >
                <Controller
                  control={control}
                  name="planKind"
                  render={({ field }) => (
                    <Choice
                      ariaLabel="Quando se paga"
                      className="w-full [&>button]:flex-1"
                      value={field.value}
                      onChange={field.onChange}
                      options={[
                        { value: 'MONTHLY', label: 'Todos os meses' },
                        { value: 'SINGLE', label: 'Pagamento único' },
                      ]}
                    />
                  )}
                />
              </Field>
              {watched.planKind === 'SINGLE' ? (
                <Field key="planDate" label="Data do pagamento" error={errors.planDate?.message} required>
                  <Input type="date" {...register('planDate')} />
                </Field>
              ) : (
                <Field
                  key="planDay"
                  label="Dia de cada mês"
                  error={errors.planDay?.message}
                  hint="Nos meses mais curtos (dia 31 em abril, por exemplo), paga-se no último dia do mês."
                  required
                >
                  <Controller
                    control={control}
                    name="planDay"
                    render={({ field }) => (
                      <ComboBox
                        allowEmpty={false}
                        ariaLabel="Dia de cada mês"
                        value={String(field.value)}
                        onChange={(v) => field.onChange(Number(v))}
                        options={MONTH_DAYS}
                      />
                    )}
                  />
                </Field>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Período, instalação e remoção" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="Início" error={errors.startsOn?.message} required>
                <Input type="date" {...register('startsOn')} />
              </Field>
              <Field label="Fim" error={errors.endsOn?.message} required>
                <Input type="date" {...register('endsOn')} />
              </Field>
              <div className="sm:col-span-2">
                <p className="mb-1 text-[13px] font-semibold text-graphite">Locais da aplicação *</p>
                <p className="mb-2 text-[12px] text-muted">Pode escolher vários.</p>
                <Controller
                  control={control}
                  name="applicationTypes"
                  render={({ field }) => {
                    const options = [...APPLICATION_OPTIONS, ...(field.value.includes('FULL_WRAP') ? ['FULL_WRAP' as const] : [])]
                    return (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {options.map((t) => (
                          <Checkbox
                            key={t}
                            checked={field.value.includes(t)}
                            onChange={(on) =>
                              field.onChange(on ? options.filter((x) => x === t || field.value.includes(x)) : field.value.filter((x) => x !== t))
                            }
                            label={APPLICATION[t]}
                          />
                        ))}
                      </div>
                    )
                  }}
                />
                {errors.applicationTypes && <p className="mt-1 text-[12px] text-bad">{errors.applicationTypes.message}</p>}
              </div>
              {hasExterior(watched.applicationTypes ?? []) && (
                <Field label="Tamanho do vinil">
                  <Controller
                    control={control}
                    name="vinylSize"
                    render={({ field }) => (
                      <ComboBox
                        allowEmpty={false}
                        value={field.value}
                        onChange={field.onChange}
                        options={Object.entries(VINYL_SIZE).map(([value, label]) => ({ value, label }))}
                      />
                    )}
                  />
                </Field>
              )}
              {watched.applicationTypes?.includes('INTERIOR') && (
                <div className="sm:col-span-2">
                  <p className="mb-2 text-[13px] font-semibold text-graphite">O que vai no interior do veículo *</p>
                  <Controller
                    control={control}
                    name="interiorItems"
                    render={({ field }) => (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {INTERIOR_ITEMS.map((item) => (
                          <Checkbox
                            key={item}
                            checked={field.value.includes(item)}
                            onChange={(on) =>
                              field.onChange(on ? INTERIOR_ITEMS.filter((x) => x === item || field.value.includes(x)) : field.value.filter((x) => x !== item))
                            }
                            label={item}
                          />
                        ))}
                      </div>
                    )}
                  />
                  {errors.interiorItems && <p className="mt-1 text-[12px] text-bad">{errors.interiorItems.message}</p>}
                </div>
              )}
              <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-3 sm:col-span-2 xl:col-span-1">
                <Field label="Data de instalação" error={errors.installation?.date?.message} required>
                  <Input type="date" {...register('installation.date')} />
                </Field>
                <Field label="Hora" error={errors.installation?.time?.message}>
                  <Input type="time" {...register('installation.time')} />
                </Field>
              </div>
              <Field label="Local de instalação" error={errors.installation?.location?.message} className="sm:col-span-2 xl:col-span-1" required>
                <Input {...register('installation.location')} placeholder="Ex.: Oficina, rua e localidade" />
              </Field>
              <label className="flex items-start gap-2 text-sm sm:col-span-2">
                <input type="checkbox" className="mt-0.5 size-4 accent-[#0876f3]" {...register('hasRemoval')} />
                <span>
                  A campanha inclui a remoção do vinil
                  {standards && (
                    <span className="block text-[12px] text-muted">
                      Começa como nos padrões da empresa ({standards.doesRemoval ? 'faz a remoção' : 'não faz a remoção'}), mas pode mudar nesta campanha.
                    </span>
                  )}
                </span>
              </label>
              {watched.hasRemoval && (
                <>
                  <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-3 sm:col-span-2 xl:col-span-1">
                    <Field label="Data de remoção" error={errors.removal?.date?.message} required>
                      <Input type="date" {...register('removal.date')} />
                    </Field>
                    <Field label="Hora" error={errors.removal?.time?.message}>
                      <Input type="time" {...register('removal.time')} />
                    </Field>
                  </div>
                  <Field label="Local de remoção" error={errors.removal?.location?.message} className="sm:col-span-2 xl:col-span-1" required>
                    <Input {...register('removal.location')} />
                  </Field>
                </>
              )}
              <Field label="Condições específicas (opcional)" error={errors.conditions?.message} className="sm:col-span-2">
                <Textarea {...register('conditions')} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Regras para a instalação" subtitle="O instalador confere estas regras antes de aplicar o vinil." />
            <CardBody className="grid gap-4">
              <Field
                label="Regras da campanha (opcional)"
                error={errors.installRules?.message}
                hint="Uma por linha. Cada regra vira um item de verificação para o instalador."
              >
                <Textarea {...register('installRules')} placeholder="Ex.: Não cobrir faróis, vidros nem sensores de estacionamento" />
              </Field>
              <Notice tone="neutral" title="Padrões da empresa">
                {terms ? (
                  <>
                    {DAMAGE_POLICY[terms.damagePolicy].label}.{' '}
                    {terms.claimDays ? `${terms.claimDays} dias para reclamação depois da remoção.` : 'Sem prazo de reclamação.'}{' '}
                  </>
                ) : (
                  'A política de danos e o prazo de reclamação da sua empresa aplicam-se ao guardar. '
                )}
                {standards && (
                  <Link to="/agency/settings" className="font-semibold underline">
                    Alterar
                  </Link>
                )}
              </Notice>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card>
            <CardHeader title="Valores da campanha" icon={<Calculator className="size-4" />} />
            <CardBody>
              {quote.error && canQuote ? (
                <div className="space-y-3">
                  <ErrorBox error={quote.error} />
                  <Button type="button" size="sm" variant="secondary" onClick={() => quote.refetch()}>
                    Tentar de novo
                  </Button>
                </div>
              ) : canQuote && quote.data ? (
                <div className={cn('space-y-3 transition-opacity', quote.isFetching && 'opacity-60')}>
                  <div>
                    <div className="text-[12px] font-semibold text-muted">Valor por mês em cada veículo (pago ao participante)</div>
                    <div className="tabular text-[32px] leading-tight font-bold">{money(quote.data.monthlyAmount)}</div>
                    <div className="text-[12px] text-muted">
                      + IVA (23%) · {money(quote.data.amountPerVehicle)} por veículo em {quote.data.months} {quote.data.months === 1 ? 'mês' : 'meses'}
                    </div>
                  </div>
                  {svc.plan && (
                    <dl className="space-y-1.5 border-t border-line pt-3 text-[13px]">
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">
                          Plano {svc.plan.name}{' '}
                          <Link to="/agency/plan" className="font-semibold text-electric">
                            (ver)
                          </Link>
                        </dt>
                        <dd className="tabular text-right">{money(svc.plan.pricePerVehicle)} por carro / mês</dd>
                      </div>
                    </dl>
                  )}
                  <dl className="space-y-1.5 border-t border-line pt-3 text-[13px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted">
                        Participantes ({quoteInput.vehiclesRequired} {quoteInput.vehiclesRequired === 1 ? 'veículo' : 'veículos'})
                        {payingAgency ? ', pagos por si' : ''}, sem IVA
                      </dt>
                      <dd className="tabular">{money(quote.data.participantsTotal)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted">
                        {svc.plan
                          ? `Plano Via Media (${quoteInput.vehiclesRequired} × ${money(svc.plan.pricePerVehicle)} × ${quote.data.months} ${quote.data.months === 1 ? 'mês' : 'meses'})`
                          : 'Gestão da Via Media'}
                      </dt>
                      <dd className="tabular">{money(quote.data.platformFee)}</dd>
                    </div>
                    <div className="flex justify-between text-sm font-bold">
                      <dt>{payingAgency ? 'A pagar à Via Media (plano)' : paymentBy ? 'Total a pagar à Via Media' : 'Total da campanha'}</dt>
                      <dd className="tabular">{money(payingAgency ? quote.data.platformFee : quote.data.agencyTotal)}</dd>
                    </div>
                    <details className="text-[12px] text-muted">
                      <summary className="cursor-pointer font-semibold text-electric">Como se calcula a sugestão</summary>
                      <ul className="mt-1.5 space-y-1">
                        {quote.data.breakdown.map((b) => (
                          <li key={b.category} className="flex justify-between gap-2">
                            <span>{CATEGORY[b.category].label}, por carro na campanha</span>
                            <span className="tabular">{money(b.perVehicle)}</span>
                          </li>
                        ))}
                        {quote.data.factors.map((f) => (
                          <li key={f.label} className="flex justify-between gap-2">
                            <span>{f.label}</span>
                            <span className="tabular">{f.value}</span>
                          </li>
                        ))}
                        <li className="flex justify-between gap-2 font-semibold text-navy">
                          <span>Sugestão por mês</span>
                          <span className="tabular">{money(quote.data.suggestedMonthly)}</span>
                        </li>
                      </ul>
                    </details>
                    <p className="text-[12px] text-muted">O plano cobra-se pelos carros ativos, a partir do momento em que a campanha ativa.</p>
                  </dl>
                </div>
              ) : (
                <p className="text-[13px] text-muted">Preencha as categorias, os locais da aplicação e o período para calcular.</p>
              )}
            </CardBody>
          </Card>
          {outdated && (
            <Notice tone="amber" title="Há uma versão mais recente">
              Outra pessoa da sua empresa alterou este rascunho. Ao recarregar, perde o que escreveu e não guardou.
              <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={onReload}>
                Recarregar o rascunho
              </Button>
            </Notice>
          )}
          <Button type="submit" variant="secondary" block loading={save.isPending} disabled={logo.pick.isPending}>
            Guardar rascunho
          </Button>
          {campaign && (
            <Button type="button" block icon={<Send className="size-4" />} loading={save.isPending} disabled={logo.pick.isPending} onClick={askPublish}>
              Publicar campanha
            </Button>
          )}
          {!campaign && <Notice tone="neutral">Guarde o rascunho para poder publicar.</Notice>}
        </div>
      </form>

      <Modal
        open={confirmPublish}
        onClose={() => setConfirmPublish(false)}
        title="Publicar campanha?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmPublish(false)}>
              Cancelar
            </Button>
            <Button icon={<FileSignature className="size-4" />} loading={publish.isPending} onClick={() => campaign && publish.mutate(campaign.id)}>
              Publicar e congelar termos
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-graphite">
          <p>Ao publicar:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>os termos ficam congelados num contrato versionado (JSON + SHA-256) — deixam de poder ser editados;</li>
            <li>as frotas e motoristas elegíveis (categoria, zona e reputação) recebem notificação e e-mail;</li>
            <li>fica registado o valor a pagar à Via Media no fluxo financeiro.</li>
          </ul>
        </div>
      </Modal>
    </>
  )
}
