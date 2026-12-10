import { ParticipationCard, ParticipationTimeline } from '@/components/common/participation'
import { deviceNow } from '@/shared/lib/clock'
import { acceptsParticipants, campaignName, categoryNames, date, money, num } from '@/shared/lib/format'
import { DocumentSides } from '@/shared/ui/inputs'
import { Badge, BrandLogo, Button, Card, cn, Empty, FileField, Loading, Modal, Notice } from '@/shared/ui/kit'
import { Banknote, Car, ChevronRight, FileUp, Megaphone, Radio, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { type RegistrationStep, TERMINAL, useCompleteRegistration, useDriverHome, useFleetRepasseLine, useInvitesPrompt, useNextPaymentCard } from './container'
import './style.css'

const STEP: Record<RegistrationStep, { title: string; text: string }> = {
  iban: { title: 'Comprovativo do IBAN', text: 'Um documento do banco com o seu nome e o IBAN que indicou no cadastro.' },
  citizen: { title: 'Cartão de Cidadão', text: 'A frente e o verso do seu Cartão de Cidadão.' },
  vehicle: { title: 'Certificado de matrícula', text: 'A frente e o verso do certificado do carro do cadastro.' },
}

/** Motorista independente com a conta por validar: o que falta enviar depois do cadastro (T-00.03). */
function CompleteRegistration() {
  const { show, steps, done, files, setFiles, errors, send, sending, vehicle } = useCompleteRegistration()
  if (!show) return null
  const set = (k: keyof typeof files) => (name: string) => setFiles((x) => ({ ...x, [k]: name }))
  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-warn text-white">
          <FileUp className="size-5" />
        </span>
        <div>
          <h2 className="text-[15px] font-bold text-navy">Complete o seu registo</h2>
          <p className="mt-0.5 text-[13px] text-graphite">
            Envie estes documentos para a Via Media validar a conta, o IBAN e o veículo. Até lá, ainda não recebe campanhas.
          </p>
        </div>
      </div>
      <ol className="mt-4 space-y-3">
        {steps.map((step) => {
          const ok = done.includes(step)
          return (
            <li key={step} className="rounded-[12px] border border-line p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-navy">
                    {STEP[step].title}
                    {step === 'vehicle' && vehicle ? ` · ${vehicle.plate}` : ''}
                  </p>
                  <p className="text-[12px] text-muted">{STEP[step].text}</p>
                </div>
                {ok && <Badge tone="green">Enviado</Badge>}
              </div>
              {!ok && (
                <div className="mt-3 space-y-3">
                  {step === 'iban' && <FileField label="Comprovativo bancário" value={files.iban} onChange={set('iban')} required />}
                  {step === 'citizen' && (
                    <DocumentSides
                      label="Cartão de Cidadão"
                      front={files.citizenFront}
                      back={files.citizenBack}
                      onChange={(citizenFront, citizenBack) => setFiles((x) => ({ ...x, citizenFront, citizenBack }))}
                      required
                    />
                  )}
                  {step === 'vehicle' && (
                    <DocumentSides
                      label="Certificado de matrícula"
                      front={files.vehicleFront}
                      back={files.vehicleBack}
                      onChange={(vehicleFront, vehicleBack) => setFiles((x) => ({ ...x, vehicleFront, vehicleBack }))}
                      required
                    />
                  )}
                  {errors[step] && (
                    <p role="alert" className="text-[12px] font-medium text-bad">
                      {errors[step]}
                    </p>
                  )}
                  <Button size="sm" loading={sending === step} disabled={!!sending && sending !== step} onClick={() => send(step)}>
                    Enviar
                  </Button>
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

function NextPaymentCard() {
  const { ready, e } = useNextPaymentCard()
  if (!e) return null
  const total = Math.round((e.estimatedAmount + e.vatAmount) * 100) / 100
  const soon = !ready && Date.parse(e.nextAllowedAt!) - deviceNow() < 48 * 3_600_000
  return (
    <Link to={`/driver/payments/${e.campaignId}`}>
      <Card className={`flex items-center gap-3 p-4 ${ready ? 'border-ok/30 bg-ok-50/60' : soon ? 'border-warn/40 bg-warn-50/60' : ''}`}>
        <span className={`grid size-10 place-items-center rounded-full text-white ${ready ? 'bg-ok' : soon ? 'bg-warn' : 'bg-electric'}`}>
          {ready ? <FileUp className="size-5" /> : <Banknote className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-navy">
            {ready
              ? 'Já pode enviar o recibo verde'
              : soon
                ? 'Prepare o recibo verde: faltam menos de 48 h'
                : `Próximo pagamento a partir de ${date(e.nextAllowedAt)}`}
          </p>
          <p className="truncate text-[12px] text-graphite">
            {e.campaignTitle} · <span className="tabular font-semibold">{money(total)}</span>
            {e.vatAmount ? ' com IVA' : ''}
          </p>
        </div>
        <ChevronRight className="size-5 text-muted" />
      </Card>
    </Link>
  )
}

function InvitesPrompt() {
  const { items, first, seenKey, dismissed, setDismissed, seen, answer } = useInvitesPrompt()
  if (!first) return null
  const close = () => {
    try {
      sessionStorage.setItem(seenKey, '1')
    } catch {
      /* sem armazenamento: volta a abrir na próxima visita */
    }
    setDismissed(first.i.id)
  }
  const text = (x: (typeof items)[number]) =>
    x.type === 'fleet'
      ? x.i.kind === 'TRANSFER'
        ? {
            title: `${x.i.fleetName} convida-o a mudar de frota`,
            body: `Passa de ${x.i.fromOrgName ?? 'a sua frota atual'} para ${x.i.fleetName}: os carros da frota atual ficam com ela, e o carro próprio vai consigo.`,
          }
        : {
            title: `${x.i.fleetName} quer trabalhar consigo`,
            body: 'Continua independente. A frota pode convidá-lo para campanhas dela: nessas, a frota recebe o pagamento e acerta consigo. Cada convite pede o seu aceite.',
          }
      : {
          title: `${x.i.fleetName} convidou-o para "${x.i.campaignTitle}"`,
          body: `${x.i.advertiserName} · ${date(x.i.startsOn)} → ${date(x.i.endsOn)}. Instalação a ${date(x.i.installation.date)} às ${x.i.installation.time} em ${x.i.installation.location}. Participa pela frota com ${x.i.plate}: a frota recebe o pagamento e ${x.i.rate != null ? `paga-lhe ${money(x.i.rate)} por mês` : 'indica depois quanto lhe paga por mês'}.`,
        }
  const buttons = (x: (typeof items)[number]) => (
    <div className="grid grid-cols-2 gap-2">
      <Button
        variant="secondary"
        loading={answer.isPending && answer.variables?.id === x.i.id && !answer.variables.accept}
        onClick={() => answer.mutate({ type: x.type, id: x.i.id, accept: false })}
      >
        Recusar
      </Button>
      <Button
        loading={answer.isPending && answer.variables?.id === x.i.id && answer.variables.accept}
        onClick={() => answer.mutate({ type: x.type, id: x.i.id, accept: true })}
      >
        {x.type === 'campaign' ? 'Participar' : 'Aceitar'}
      </Button>
    </div>
  )
  return (
    <>
      {items.map((x) => (
        <Card key={x.i.id} className="border-electric/30 p-4">
          <p className="text-[14px] font-bold text-navy">{text(x).title}</p>
          <p className="mt-1 mb-3 text-[13px] text-graphite">{text(x).body}</p>
          {buttons(x)}
        </Card>
      ))}
      <Modal
        open={!seen && dismissed !== first.i.id}
        onClose={close}
        title={text(first).title}
        footer={
          <Button variant="ghost" onClick={close}>
            Responder depois
          </Button>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-graphite">{text(first).body}</p>
          {buttons(first)}
        </div>
      </Modal>
    </>
  )
}

export default function DriverHome() {
  const { me, independent, monthly, vehicles, cvs, tracking, campaigns } = useDriverHome()
  if (vehicles.isLoading || cvs.isLoading) return <Loading />
  const vehicle = vehicles.data?.[0]
  const current = (cvs.data ?? []).filter((cv) => !TERMINAL.includes(cv.status)).sort((a, b) => a.slot.date.localeCompare(b.slot.date))
  const mine = new Set((cvs.data ?? []).map((cv) => cv.campaignId))
  const open = (campaigns.data ?? []).filter((c) => acceptsParticipants(c) && !mine.has(c.id))
  return (
    <div className="space-y-4">
      <InvitesPrompt />
      <CompleteRegistration />
      {vehicle ? (
        <Card className="flex items-center gap-3 p-4">
          <div className="grid size-11 place-items-center rounded-xl bg-electric-50 text-electric">
            <Car className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold">{vehicle.plate}</p>
            <p className="truncate text-[12px] text-muted">
              {vehicle.brand} {vehicle.model} · {vehicle.municipality}
            </p>
            <p className="truncate text-[12px] text-muted">Faz: {categoryNames(vehicle.categories)}</p>
          </div>
          {vehicle.status === 'ACTIVE' ? <Badge tone="green">Ativo</Badge> : <Badge tone="amber">Docs pendentes</Badge>}
        </Card>
      ) : (
        <Notice tone="amber" title="Sem veículo atribuído">
          Peça ao gestor da frota para lhe atribuir um veículo.
        </Notice>
      )}

      {tracking.data?.activeCampaignTitle && (
        <Link to="/driver/tracking">
          {/* Localização desligada em campanha: alerta em vermelho, porque os km deixam de contar. */}
          <Card
            className={cn(
              'flex items-center gap-3 p-4',
              tracking.data.trackingAllowed ? 'border-ok/30 bg-ok-50/60' : 'border-bad/40 bg-bad-50 ring-2 ring-bad/10',
            )}
          >
            <span className={cn('relative grid size-10 place-items-center rounded-full text-white', tracking.data.trackingAllowed ? 'bg-ok' : 'bg-bad')}>
              {tracking.data.trackingAllowed ? <Radio className="size-5" /> : <TriangleAlert className="size-5" />}
              {tracking.data.trackingAllowed && <span className="absolute inset-0 animate-ping rounded-full bg-ok/40" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn('text-[13px] font-semibold', tracking.data.trackingAllowed ? 'text-ok' : 'text-bad')}>
                {tracking.data.trackingAllowed ? 'Localização ativa durante a campanha' : 'Alerta: localização desligada. Ligue-a para contar os km.'}
              </p>
              <p className="truncate text-[12px] text-graphite">
                {tracking.data.activeCampaignTitle} · {num(tracking.data.kmToday, 1)} km hoje · {num(tracking.data.kmTotal)} km no total
              </p>
            </div>
            <ChevronRight className="size-5 text-muted" />
          </Card>
        </Link>
      )}

      {independent && <NextPaymentCard />}

      <h2 className="pt-2 text-[15px] font-bold">As minhas campanhas</h2>
      {current.length ? (
        current.map((cv) => {
          // A campanha em que está: destacada, com a marca, o valor e o estado, acima das campanhas abertas.
          const c = campaigns.data?.find((x) => x.id === cv.campaignId)
          const live = cv.status === 'INSTALLED' || cv.status === 'ACTIVE'
          const viaFleet = independent && !!me && cv.orgId !== me.orgId
          return (
            <div key={cv.id} className="space-y-2 rounded-2xl border-2 border-electric/40 bg-electric-50/60 p-2.5">
              <Link to={`/driver/campaigns/${cv.campaignId}`} className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-card">
                {c ? (
                  <BrandLogo src={c.logoUrl} name={c.advertiserName} color={c.brandColor} />
                ) : (
                  <span className="grid size-10 place-items-center rounded-xl bg-electric-50 text-electric">
                    <Megaphone className="size-5" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <Badge tone={live ? 'green' : 'blue'}>{live ? 'Em curso' : `Instalação a ${date(cv.slot.date)}`}</Badge>
                  <p className="mt-1 truncate text-[14px] font-bold text-navy">{c ? campaignName(c) : cv.campaignTitle}</p>
                  {viaFleet ? (
                    <p className="text-[12px] text-muted">
                      {c ? `Até ${date(c.endsOn)}` : 'Pela frota'}
                      <FleetRepasseLine campaignId={cv.campaignId} fleetOrgId={cv.orgId} fleetName={cv.orgName} />
                    </p>
                  ) : (
                    c && (
                      <p className="tabular text-[12px] text-graphite">
                        <span className="font-bold text-electric">{monthly(c)}</span> · até {date(c.endsOn)}
                      </p>
                    )
                  )}
                </div>
                <ChevronRight className="size-5 text-muted" />
              </Link>
              <ParticipationCard cv={cv} showPlate={false} />
              <details className="rounded-xl border border-line bg-white px-4 py-2">
                <summary className="cursor-pointer text-[13px] font-semibold text-electric">Linha do tempo</summary>
                <div className="py-3">
                  <ParticipationTimeline cv={cv} />
                </div>
              </details>
            </div>
          )
        })
      ) : (
        <Card>
          <Empty
            title="Sem campanhas em curso"
            action={
              <Link to="/driver/campaigns">
                <Button size="sm">Ver campanhas</Button>
              </Link>
            }
          >
            {independent
              ? 'Quando aceitar uma campanha, a confirmação de 72h e o lembrete de 24h aparecem aqui.'
              : 'As campanhas do seu veículo aparecem aqui quando o gestor da frota as aceitar.'}
          </Empty>
        </Card>
      )}

      {independent && open.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between pt-2">
            <h2 className="text-[15px] font-bold">Campanhas abertas</h2>
            <Link to="/driver/campaigns" className="text-[13px] font-semibold text-electric">
              Ver todas
            </Link>
          </div>
          {open.slice(0, 2).map((c) => (
            <Link key={c.id} to={`/driver/campaigns/${c.id}`}>
              <Card className="mt-2 flex items-center gap-3 p-3">
                <BrandLogo src={c.logoUrl} name={c.advertiserName} color={c.brandColor} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-navy">{campaignName(c)}</p>
                  <p className="tabular text-[13px] font-bold text-electric">{monthly(c)}</p>
                </div>
                <ChevronRight className="size-5 text-muted" />
              </Card>
            </Link>
          ))}
        </section>
      )}
    </div>
  )
}

function FleetRepasseLine({ campaignId, fleetOrgId, fleetName }: { campaignId: string; fleetOrgId: string; fleetName: string }) {
  const { r } = useFleetRepasseLine({ campaignId, fleetOrgId })
  return (
    <span className="ml-1 font-normal">
      · pela frota {fleetName}, que recebe o pagamento e{' '}
      {r?.rate != null ? <strong className="font-semibold text-navy">paga-lhe {money(r.rate)} por mês</strong> : 'ainda vai indicar quanto lhe paga por mês'}
    </span>
  )
}
