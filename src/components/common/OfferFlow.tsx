import { endpoints, qk } from '@/shared/api/endpoints'
import type { Campaign, Category, Offer } from '@/shared/api/types'
import {
  acceptsParticipants,
  CATEGORIES,
  CATEGORY,
  categoryNames,
  CONFIRM_RULE,
  DAMAGE_POLICY,
  dateTime,
  money,
  monthlyAmount,
  OFFER_STATUS,
  paymentPlanText,
  plusVat,
  zonesText,
} from '@/shared/lib/format'
import { toast, useAction } from '@/shared/ui/feedback'
import { Choice, ComboBox } from '@/shared/ui/inputs'
import { Badge, Button, Card, CardBody, CardHeader, cn, Input, Modal, Notice, StatusBadge, Steps } from '@/shared/ui/kit'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Check, FileSignature, Hash, ListChecks, Search } from 'lucide-react'
import { useState } from 'react'

export const inv = (campaignId: string) => [qk.offers, qk.campaigns, qk.cvs, qk.eligibility, qk.eligible(campaignId)]

export const plates = (n: number) => `${n} matrícula${n === 1 ? '' : 's'}`

export const slots = (n: number) => `${n} vaga${n === 1 ? '' : 's'}`

export function OfferFlow({ campaign, independent }: { campaign: Campaign; independent?: boolean }) {
  const offers = useQuery({ queryKey: [...qk.offers, campaign.id], queryFn: () => endpoints.offers(campaign.id) })
  // Uma oferta deixada a meio (sem os termos aceites) não conta: recomeça-se pela escolha.
  const offer = offers.data?.filter((o) => !['EXPIRED', 'WITHDRAWN', 'PLEDGED'].includes(o.status)).at(-1)
  const left = campaign.vehiclesRequired - campaign.vehiclesConfirmed
  const [chosen, setChosen] = useState<string[]>([])
  const [step, setStep] = useState<'idle' | 'plates' | 'terms'>('idle')
  // O independente participa com o próprio carro: vê logo se ele pode entrar, antes de ler os termos.
  const ownCar = useQuery({ queryKey: qk.eligible(campaign.id), queryFn: () => endpoints.eligibleVehicles(campaign.id), enabled: !!independent })
  const own = ownCar.data?.[0]
  // Os carros de independentes associados só entram quando eles aceitam o convite: até lá, contam à parte.
  const invites = useQuery({
    queryKey: ['fleet-campaign-invites', campaign.id],
    queryFn: () => endpoints.fleetCampaignInvites(campaign.id),
    enabled: !!offer && !independent,
  })
  const pending = (invites.data ?? []).filter((i) => i.status === 'PENDING').length

  if (offers.isLoading) return null
  const open = acceptsParticipants(campaign)
  const n = chosen.length
  const invitesText = `${pending} convite${pending === 1 ? '' : 's'} a independente${pending === 1 ? '' : 's'}`
  const chosenText = (k: number) => `${plates(k)} escolhida${k === 1 ? '' : 's'}`
  const offered = offer?.vehiclesOffered ?? 0
  // Só convites por responder: ainda nenhuma vaga ficou reservada.
  const waitingOnly = offer?.status === 'VEHICLES_ASSIGNED' && offered === 0 && pending > 0
  const steps = [
    {
      label: independent
        ? 'Quero participar'
        : offer
          ? pending
            ? offered
              ? `${chosenText(offered)} + ${invitesText}`
              : invitesText
            : chosenText(offered)
          : n
            ? chosenText(n)
            : 'Escolha das matrículas',
      state: offer || step === 'terms' ? 'done' : 'current',
    },
    {
      label: 'Aceitação dos termos',
      detail: offer?.acceptance ? `${offer.acceptance.acceptedBy} · ${dateTime(offer.acceptance.acceptedAt)}` : 'Leitura e aceitação das condições',
      state: offer?.acceptance ? 'done' : offer || step === 'terms' ? 'current' : 'todo',
    },
    {
      label: independent ? 'Veículo indicado automaticamente' : 'Vagas reservadas',
      detail: waitingOnly
        ? `À espera da resposta ${pending === 1 ? 'do independente associado' : 'dos independentes associados'}`
        : pending
          ? `${invitesText} por responder`
          : 'Controlo, instalação, comprovação e substituições',
      state: waitingOnly ? 'current' : offer?.status === 'VEHICLES_ASSIGNED' ? 'done' : offer?.status === 'ACCEPTED' ? 'current' : 'todo',
    },
  ] as const

  return (
    <Card>
      <CardHeader
        title="Participação"
        subtitle={offer ? undefined : `${slots(left)} disponíve${left === 1 ? 'l' : 'is'}`}
        actions={offer && (waitingOnly ? <Badge tone="amber">Convite enviado</Badge> : <StatusBadge map={OFFER_STATUS} value={offer.status} />)}
      />
      <CardBody className="space-y-4">
        <Steps steps={steps.map((s) => ({ ...s }))} />
        {!offer &&
          open &&
          independent &&
          (own?.reason || (ownCar.data && !own) ? (
            <Notice tone="amber">{own ? `${own.vehicle.plate}: ${own.reason}.` : 'Registe primeiro o seu veículo para participar.'}</Notice>
          ) : (
            <Button block icon={<FileSignature className="size-4" />} disabled={ownCar.isLoading} onClick={() => setStep('terms')}>
              Aceitar campanha
            </Button>
          ))}
        {!offer && open && !independent && (
          <div className="space-y-2">
            {n > 0 && (
              <p className="text-[13px] text-graphite">
                <strong>{plates(n)}</strong> para {slots(left)}. Ainda nada ficou reservado: pode alterar a escolha antes de aceitar os termos.
              </p>
            )}
            <Button block variant={n ? 'secondary' : 'primary'} icon={<ListChecks className="size-4" />} onClick={() => setStep('plates')}>
              {n ? 'Alterar as matrículas' : 'Escolher as matrículas'}
            </Button>
            {n > 0 && (
              <Button block icon={<FileSignature className="size-4" />} onClick={() => setStep('terms')}>
                Continuar com {plates(n)}: ler os termos
              </Button>
            )}
          </div>
        )}
        {!offer && !open && (
          <Notice tone="neutral">
            {campaign.enrollmentClosed ? 'As inscrições fecharam 24 h antes da instalação.' : 'A campanha já não aceita novas ofertas.'}
          </Notice>
        )}
        {offer && !independent && <FleetInvitesStatus campaignId={campaign.id} />}
        {/* Termos aceites sem matrículas (uma oferta antiga, de antes da reserva num só passo): escolhe-as agora. */}
        {offer?.status === 'ACCEPTED' && !independent && <AssignPlates campaign={campaign} offer={offer} />}
        {offer?.acceptance && (
          <p className="flex items-center gap-1.5 text-[12px] text-muted">
            <Hash className="size-3.5" /> Contrato v{offer.acceptance.snapshotVersion} · SHA-256 {offer.acceptance.snapshotSha256.slice(0, 16)}… · IP{' '}
            {offer.acceptance.ip}
          </p>
        )}
      </CardBody>
      {!offer && !independent && (
        <Modal
          open={step === 'plates'}
          onClose={() => setStep('idle')}
          wide="xl"
          title="Escolha das matrículas"
          subtitle={`${campaign.advertiserName} — ${campaign.title} · ${slots(left)}`}
          footer={
            <Button disabled={!n} icon={<FileSignature className="size-4" />} onClick={() => setStep('terms')}>
              Continuar com {plates(n)}: ler os termos
            </Button>
          }
        >
          <PlateSelector campaign={campaign} max={left} selected={chosen} onChange={setChosen} wide />
        </Modal>
      )}
      {!offer && (
        <TermsModal
          open={step === 'terms'}
          onClose={() => setStep('idle')}
          onBack={independent ? undefined : () => setStep('plates')}
          campaign={campaign}
          plates={independent ? [] : chosen}
          independent={independent}
          onDone={() => {
            setChosen([])
            setStep('idle')
          }}
        />
      )}
    </Card>
  )
}

export function TermsModal({
  open,
  onClose,
  onBack,
  campaign,
  plates: chosen,
  independent,
  onDone,
}: {
  open: boolean
  onClose: () => void
  onBack?: () => void
  campaign: Campaign
  plates: string[]
  independent?: boolean
  onDone: () => void
}) {
  const [agree, setAgree] = useState(false)
  // Termos e reserva no mesmo pedido: se não houver vagas, nada fica aceite e a escolha continua aberta.
  const accept = useAction(() => endpoints.participate(campaign.id, chosen), {
    invalidate: [...inv(campaign.id), ['fleet-campaign-invites', campaign.id]],
    onSuccess: (r) => {
      const reserved = `${slots(r.campaignVehicles.length)} reservada${r.campaignVehicles.length === 1 ? '' : 's'}`
      toast.success(
        independent
          ? 'Termos aceites: o seu carro está na campanha'
          : `Termos aceites: ${reserved}${r.invited ? ` e ${r.invited} convite${r.invited === 1 ? '' : 's'} a independentes` : ''}`,
      )
      setAgree(false)
      onDone()
    },
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Aceitação dos termos"
      subtitle={`${campaign.advertiserName} — ${campaign.title}`}
      wide
      footer={
        <>
          {onBack && (
            <Button variant="secondary" icon={<ArrowLeft className="size-4" />} onClick={onBack}>
              Voltar às matrículas
            </Button>
          )}
          <Button icon={<Check className="size-4" />} disabled={!agree} loading={accept.isPending} onClick={() => accept.mutate(undefined)}>
            {independent ? 'Aceitar termos' : `Aceitar e reservar ${slots(chosen.length)}`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="max-h-56 overflow-y-auto rounded-lg border border-line bg-surface p-4 text-[13px] text-graphite">
          <p className="font-semibold text-navy">Termos congelados (contrato v{campaign.snapshot?.version})</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              Valor: {plusVat(monthlyAmount(campaign))} por mês em cada veículo ({money(campaign.amountPerVehicle, 0)} sem IVA no total da campanha). Quem está
              isento de IVA recebe só o valor.
            </li>
            <li>
              {paymentPlanText(campaign.paymentPlan)}. A fatura-recibo é carregada a partir da data de cada prestação, e o pagamento é disponibilizado em até 5
              dias úteis.
            </li>
            <li>
              Período {campaign.startsOn} → {campaign.endsOn}; instalação {campaign.installation.date} {campaign.installation.time} em{' '}
              {campaign.installation.location}
              {campaign.removal ? `; remoção ${campaign.removal.date}` : ''}.
            </li>
            <li>
              Categorias: {categoryNames(campaign.categories)} · locais: {zonesText(campaign.zones)}.
            </li>
            <li>{CONFIRM_RULE.text}</li>
            <li>{DAMAGE_POLICY[campaign.damagePolicy].rule}</li>
            {campaign.installRules.map((r) => (
              <li key={r}>{r}</li>
            ))}
            <li>{campaign.conditions}</li>
          </ul>
          <p className="mt-3 text-[11px] break-all text-muted">SHA-256: {campaign.snapshot?.sha256}</p>
        </div>
        {!independent && (
          <p className="text-[13px] text-graphite">
            Vai reservar {plates(chosen.length)}. Para trocar alguma, volte às matrículas: até aceitar, nada fica gravado.
          </p>
        )}
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[#0876f3]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          Li e aceito as condições desta campanha. A aceitação guarda o hash dos termos, o IP, o dispositivo e o horário.
        </label>
      </div>
    </Modal>
  )
}

export type PlateView = 'cards' | 'list'

export type PlateStatus = 'all' | 'ok' | 'selected' | 'blocked'

export const VIEW_KEY = 'vm-plates-view-2'

export const savedView = (): PlateView | null => {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    return v === 'cards' || v === 'list' ? v : null
  } catch {
    return null
  }
}

export const sortPt = (a: string, b: string) => a.localeCompare(b, 'pt')

export function PlateSelector({
  campaign,
  max,
  selected,
  onChange,
  children,
  wide,
}: {
  campaign: Campaign
  max: number
  selected: string[]
  onChange: (ids: string[]) => void
  children?: React.ReactNode
  wide?: boolean
}) {
  const eligible = useQuery({ queryKey: qk.eligible(campaign.id), queryFn: () => endpoints.eligibleVehicles(campaign.id) })
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<PlateView | null>(savedView)
  const [status, setStatus] = useState<PlateStatus>('all')
  const [category, setCategory] = useState('')
  const [place, setPlace] = useState('')
  const [brand, setBrand] = useState('')
  const all = eligible.data ?? []
  const view: PlateView = picked ?? 'list'
  const chooseView = (v: PlateView) => {
    setPicked(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      /* sem armazenamento: vale só nesta abertura */
    }
  }
  const okCount = all.filter((x) => !x.reason).length
  const places = [...new Set(all.map((x) => x.vehicle.municipality))].sort(sortPt)
  const brands = [...new Set(all.map((x) => x.vehicle.brand))].sort(sortPt)
  const term = q.trim().toLowerCase()
  const filtered = !!term || status !== 'all' || !!category || !!place || !!brand
  const matches = all.filter(
    ({ vehicle: v, reason }) =>
      (!term || `${v.plate} ${v.brand} ${v.model} ${v.municipality} ${v.driverName ?? ''}`.toLowerCase().includes(term)) &&
      (!category || v.categories.includes(category as Category)) &&
      (!place || v.municipality === place) &&
      (!brand || v.brand === brand) &&
      (status === 'all' || (status === 'ok' ? !reason : status === 'blocked' ? !!reason : selected.includes(v.id))),
  )
  const shown = [...matches.filter((x) => !x.reason), ...matches.filter((x) => x.reason)]
  const selectable = shown.filter((x) => !x.reason).map((x) => x.vehicle.id)
  const blocked = all.length - okCount
  const allShownSelected = selectable.length > 0 && selectable.every((id) => selected.includes(id))
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : selected.length < max ? [...selected, id] : selected)
  const toggleAll = () => {
    if (allShownSelected) return onChange(selected.filter((id) => !selectable.includes(id)))
    const next = [...new Set([...selected, ...selectable])]
    if (next.length > max) toast.info(`Só há ${slots(max)}`, `Ficaram selecionadas as primeiras ${max} matrículas.`)
    onChange(next.slice(0, max))
  }
  const clear = () => {
    setQ('')
    setStatus('all')
    setCategory('')
    setPlace('')
    setBrand('')
  }
  const situation = (reason: string | null, linked?: { userName: string } | null) =>
    reason ? (
      <span className="text-bad">{reason}</span>
    ) : linked ? (
      <span className="text-electric">Independente associado: {linked.userName} recebe um convite</span>
    ) : (
      <span className="text-ok">Pode participar</span>
    )
  const height = wide ? 'max-h-[55vh]' : 'max-h-80'
  const empty = !shown.length && (
    <p className="py-4 text-center text-[13px] text-muted">
      {eligible.isLoading
        ? 'A carregar as matrículas…'
        : all.length
          ? 'Nenhuma matrícula corresponde à pesquisa e aos filtros.'
          : 'A frota ainda não tem veículos.'}
    </p>
  )
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-navy">
        Escolha as matrículas ({selected.length}/{slots(max)})
        <span className="ml-2 font-normal text-muted">
          {okCount} pode{okCount === 1 ? '' : 'm'} participar
          {blocked ? ` · ${blocked} não faz${blocked === 1 ? '' : 'em'} esta campanha (no fim da lista)` : ''}
          {filtered && all.length ? ` · a mostrar ${shown.length} de ${all.length}` : ''}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted" />
          <Input keepCase className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar matrícula, modelo ou motorista" />
        </span>
        <Choice
          ariaLabel="Como mostrar as matrículas"
          value={view}
          onChange={chooseView}
          options={[
            { value: 'list', label: 'Lista' },
            { value: 'cards', label: 'Cartões' },
          ]}
        />
        <Button size="sm" variant="secondary" disabled={!selectable.length} onClick={toggleAll}>
          {allShownSelected ? (filtered ? 'Desmarcar as filtradas' : 'Desmarcar tudo') : filtered ? 'Selecionar as filtradas' : 'Selecionar tudo'}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Choice
          ariaLabel="Situação"
          className="flex-wrap"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: `Todas (${all.length})` },
            { value: 'ok', label: `Podem participar (${okCount})` },
            { value: 'selected', label: `Escolhidas (${selected.length})` },
            { value: 'blocked', label: `Não fazem (${blocked})` },
          ]}
        />
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <ComboBox
            ariaLabel="Categoria"
            placeholder="Categoria"
            className="sm:w-44"
            value={category}
            onChange={setCategory}
            options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY[c].label }))}
          />
          <ComboBox ariaLabel="Concelho" placeholder="Concelho" className="sm:w-44" value={place} onChange={setPlace} options={places} />
          <ComboBox ariaLabel="Marca" placeholder="Marca" className="sm:w-44" value={brand} onChange={setBrand} options={brands} />
          {filtered && (
            <Button size="sm" variant="ghost" onClick={clear}>
              Limpar filtros
            </Button>
          )}
        </div>
      </div>
      {view === 'cards' ? (
        <div className={cn('grid content-start gap-2 overflow-y-auto pr-1', height, wide && 'sm:grid-cols-2 xl:grid-cols-3')}>
          {shown.map(({ vehicle: v, reason, linked }) => (
            <label
              key={v.id}
              className={cn(
                'flex items-center gap-3 rounded-[10px] border p-3 transition-colors',
                reason
                  ? 'cursor-not-allowed border-line bg-surface opacity-60'
                  : selected.includes(v.id)
                    ? 'cursor-pointer border-electric bg-electric-50'
                    : 'cursor-pointer border-line hover:border-electric/40',
              )}
            >
              <input type="checkbox" className="size-4 accent-[#0876f3]" disabled={!!reason} checked={selected.includes(v.id)} onChange={() => toggle(v.id)} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold whitespace-nowrap">{v.plate}</span>
                <span className="block text-[12px] text-muted">
                  {v.brand} {v.model} · {categoryNames(v.categories)} · {v.municipality}
                  {v.driverName ? ` · ${v.driverName}` : ''}
                </span>
                {linked && !reason && (
                  <span className="mt-0.5 block text-[12px] font-medium text-electric">
                    Independente associado: {linked.userName} recebe um convite e aceita na app
                  </span>
                )}
                {reason && <span className="mt-0.5 block text-[12px] font-medium text-bad">{reason}</span>}
              </span>
            </label>
          ))}
          {empty}
        </div>
      ) : (
        // Lista: uma linha fina por carro. Num espaço estreito (telemóvel, cartão lateral), as colunas juntam-se em duas linhas.
        <div className={cn('@container overflow-y-auto rounded-[10px] border border-line', height)}>
          <div className="sticky top-0 z-[1] hidden grid-cols-[16px_88px_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,2fr)] gap-x-3 border-b border-line bg-surface px-3 py-2 text-[11px] font-semibold tracking-wide text-muted uppercase @2xl:grid">
            <span />
            <span>Matrícula</span>
            <span>Modelo</span>
            <span>Categorias</span>
            <span>Concelho</span>
            <span>Motorista</span>
            <span>Situação</span>
          </div>
          {shown.map(({ vehicle: v, reason, linked }) => {
            const on = selected.includes(v.id)
            return (
              <label
                key={v.id}
                className={cn(
                  'grid grid-cols-[16px_minmax(0,1fr)] items-center gap-x-3 border-b border-line px-3 py-1.5 text-[13px] last:border-b-0 @2xl:grid-cols-[16px_88px_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,2fr)]',
                  reason ? 'cursor-not-allowed bg-surface/70 text-muted' : on ? 'cursor-pointer bg-electric-50' : 'cursor-pointer hover:bg-electric-50/50',
                )}
              >
                <input
                  type="checkbox"
                  aria-label={v.plate}
                  className="size-4 accent-[#0876f3]"
                  disabled={!!reason}
                  checked={on}
                  onChange={() => toggle(v.id)}
                />
                <span className="min-w-0 @2xl:hidden">
                  <span className="block truncate">
                    <strong className={reason ? 'font-semibold' : 'font-bold text-navy'}>{v.plate}</strong>
                    <span className="text-muted">
                      {' '}
                      · {v.brand} {v.model} · {v.municipality}
                      {v.driverName ? ` · ${v.driverName}` : ''}
                    </span>
                  </span>
                  {(reason || linked) && <span className="block truncate text-[12px]">{situation(reason, linked)}</span>}
                </span>
                <span className="hidden @2xl:contents">
                  <span className={cn('tabular whitespace-nowrap', reason ? 'font-semibold' : 'font-bold text-navy')}>{v.plate}</span>
                  <span className="truncate" title={`${v.brand} ${v.model}`}>
                    {v.brand} {v.model}
                  </span>
                  <span className="truncate" title={categoryNames(v.categories)}>
                    {categoryNames(v.categories)}
                  </span>
                  <span className="truncate">{v.municipality}</span>
                  <span className="truncate">{v.driverName ?? '—'}</span>
                  <span className="truncate text-[12px] font-medium" title={reason ?? undefined}>
                    {situation(reason, linked)}
                  </span>
                </span>
              </label>
            )
          })}
          {empty}
        </div>
      )}
      {children}
      <p className="text-[12px] text-muted">
        A reserva é atómica: só confirma se ainda houver vagas e se nenhum veículo estiver noutra campanha no mesmo período.
      </p>
    </div>
  )
}

export const INVITE_LABEL = { PENDING: ['À espera', 'amber'], ACCEPTED: ['Aceitou', 'green'], DECLINED: ['Recusou', 'neutral'] } as const

export function FleetInvitesStatus({ campaignId }: { campaignId: string }) {
  const { data = [] } = useQuery({ queryKey: ['fleet-campaign-invites', campaignId], queryFn: () => endpoints.fleetCampaignInvites(campaignId) })
  if (!data.length) return null
  return (
    <div className="rounded-[10px] border border-line">
      <p className="border-b border-line px-3 py-2 text-[12px] font-semibold text-muted">Convites a independentes associados</p>
      <ul className="divide-y divide-line text-[13px]">
        {data.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-2 px-3 py-2">
            <span>
              <span className="font-semibold text-navy">{i.userName}</span> <span className="text-muted">· {i.plate}</span>
            </span>
            <Badge tone={INVITE_LABEL[i.status][1]}>{INVITE_LABEL[i.status][0]}</Badge>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function AssignPlates({ campaign, offer }: { campaign: Campaign; offer: Offer }) {
  const [selected, setSelected] = useState<string[]>([])
  const assign = useAction(() => endpoints.assignVehicles(offer.id, selected), {
    success: (r) => `${slots(r.campaignVehicles.length)} reservada${r.campaignVehicles.length === 1 ? '' : 's'}`,
    invalidate: inv(campaign.id),
  })
  return (
    <div className="border-t border-line pt-4">
      <PlateSelector campaign={campaign} max={offer.vehiclesOffered} selected={selected} onChange={setSelected}>
        <Button block disabled={!selected.length} loading={assign.isPending} onClick={() => assign.mutate(undefined)}>
          Confirmar e reservar vagas
        </Button>
      </PlateSelector>
    </div>
  )
}
