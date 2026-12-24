import { LockedFeature } from '@/components/agency/plan'
import { CampaignFacts } from '@/components/common/CampaignFacts'
import { FilterSelect, ListToolbar, SearchBox } from '@/components/common/listTools'
import { IssueNote } from '@/components/common/paymentIssue'
import { ReceiptsCard } from '@/components/common/receipts'
import type { CampaignVehicle } from '@/shared/api/types'
import {
  CAMPAIGN_STATUS,
  campaignName,
  CATEGORY,
  CONFIRM_RULE,
  CV_STATUS,
  date,
  dateTime,
  formatIban,
  money,
  num,
  RECEIVABLE_STATUS,
  shortDate,
  zoneLabel,
} from '@/shared/lib/format'
import { MapView } from '@/shared/map/MapView'
import { BarList, ColumnChart } from '@/shared/ui/charts'
import { PhotoGrid, confirmAction } from '@/shared/ui/feedback'
import {
  Badge,
  BrandLogo,
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorBox,
  KeyValues,
  Loading,
  Modal,
  Notice,
  PageHeader,
  Progress,
  Stat,
  StatusBadge,
  Table,
  Td,
  Th,
} from '@/shared/ui/kit'
import { BellRing, CalendarClock, Camera, Car, ChevronRight, FileText, Gauge, Hash, Landmark, MapPin, Route, TriangleAlert, Users } from 'lucide-react'
import { Link } from 'react-router'
import { CAT_COLOR, useCampaignDashboardPage, useCampaignVehicles, usePlatePhotos } from './container'
import './style.css'

export default function CampaignDashboardPage({ brand = false }: { brand?: boolean }) {
  const { base, showContract, setShowContract, dash, positions, cvs, cancel, photosOf, setPhotosOf } = useCampaignDashboardPage({ brand })
  if (dash.isLoading) return <Loading />
  if (dash.error) return <ErrorBox error={dash.error} />
  const d = dash.data!
  const c = d.campaign
  const live = ['ACTIVE', 'REMOVING', 'COMPLETED'].includes(c.status)

  return (
    <>
      <PageHeader
        back={base}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <BrandLogo src={c.logoUrl} name={c.advertiserName} color={c.brandColor} /> {campaignName(c)} <StatusBadge map={CAMPAIGN_STATUS} value={c.status} />
          </span>
        }
        subtitle={`${date(c.startsOn)} → ${date(c.endsOn)} · ${c.zones.map(zoneLabel).join(', ')}`}
        actions={
          <>
            {!brand && ['OPEN', 'FILLED'].includes(c.status) && (
              <Button
                variant="danger"
                loading={cancel.isPending}
                onClick={async () =>
                  (await confirmAction({
                    title: 'Cancelar a campanha?',
                    body: 'As vagas reservadas são libertadas.',
                    confirmLabel: 'Cancelar a campanha',
                    danger: true,
                  })) && cancel.mutate(undefined)
                }
              >
                Cancelar
              </Button>
            )}
            {!brand && (
              <Button variant="secondary" icon={<Hash className="size-4" />} onClick={() => setShowContract(true)}>
                Contrato
              </Button>
            )}
            <Link to={`${base}/${c.id}/report`}>
              <Button icon={<FileText className="size-4" />} disabled={!live}>
                Relatório final
              </Button>
            </Link>
          </>
        }
      />

      <Notice tone={c.startedAt ? 'green' : 'neutral'} className="mb-5" icon={<CalendarClock className="size-4" />}>
        {c.startedAt ? `Campanha iniciada ${dateTime(c.startedAt)}` : 'A campanha inicia quando o instalador der baixa em todos os veículos.'}
        {c.completedAt ? ` · Concluída ${dateTime(c.completedAt)}` : ''}
      </Notice>

      {d.brandPayment === null && (
        <Notice tone="neutral" className="mb-5" icon={<Landmark className="size-4" />}>
          A empresa de publicidade ainda não indicou o valor e a data do pagamento.
        </Notice>
      )}
      {d.brandPayment && (
        <Card className="mb-5">
          <CardHeader
            title="Pagamento da campanha"
            subtitle={`A transferência é feita para ${d.brandPayment.agencyName}`}
            icon={<Landmark className="size-4" />}
            actions={
              <>
                <StatusBadge map={RECEIVABLE_STATUS} value={d.brandPayment.status} />
                <Link to={`/brand/payments/pay/${c.id}`} className="text-[13px] font-semibold whitespace-nowrap text-electric">
                  Abrir em Pagamentos
                </Link>
              </>
            }
          />
          <CardBody>
            {/* Problema reportado pela agência depois do pagamento: a marca vê-o aqui e resolve em Pagamentos. */}
            <IssueNote issue={d.brandPayment.issue} wide className="mb-4" />
            <KeyValues
              cols={3}
              items={[
                ['Valor', money(d.brandPayment.amount)],
                ['Data de pagamento', date(d.brandPayment.dueOn)],
                ['IBAN', formatIban(d.brandPayment.iban)],
                ['Empresa', d.brandPayment.agencyName],
                ['NIF', d.brandPayment.agencyNif],
                ['Morada', d.brandPayment.agencyAddress || '—'],
              ]}
            />
          </CardBody>
        </Card>
      )}

      {d.confirmation && ['OPEN', 'FILLED', 'INSTALLING'].includes(c.status) && (d.confirmation.unconfirmed.length > 0 || d.confirmation.openSlots > 0) && (
        <Card className={`mb-5 ${d.confirmation.unconfirmed.length ? 'border-warn/40' : ''}`}>
          <CardHeader title="Confirmações e vagas" subtitle={CONFIRM_RULE.text} icon={<BellRing className="size-4" />} />
          <CardBody className="space-y-3 text-[13px]">
            <div className="flex flex-wrap items-center gap-2">
              {d.confirmation.openSlots > 0 &&
                (c.enrollmentClosed ? (
                  <Badge tone="neutral">
                    Inscrições fechadas: a campanha segue com {c.vehiclesConfirmed} de {c.vehiclesRequired} carros
                  </Badge>
                ) : (
                  <Badge tone="amber">
                    {d.confirmation.openSlots === 1
                      ? 'Falta 1 vaga: a campanha está na lista dos participantes'
                      : `Faltam ${d.confirmation.openSlots} vagas: a campanha está na lista dos participantes`}
                  </Badge>
                ))}
              {!d.confirmation.unconfirmed.length && <span className="text-muted">Todos os carros reservados confirmaram.</span>}
            </div>
            {d.confirmation.unconfirmed.length > 0 && (
              <p className="flex flex-wrap items-center gap-1.5">
                <span className="text-muted">Sem confirmação (perdem a vaga 48 h antes):</span>
                {d.confirmation.unconfirmed.map((plate) => (
                  <Badge key={plate} tone="red">
                    {plate}
                  </Badge>
                ))}
              </p>
            )}
          </CardBody>
        </Card>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="col-span-2 p-4">
          <div className="flex items-start justify-between">
            <span className="text-[12px] font-semibold tracking-wide text-muted uppercase">Vagas preenchidas</span>
            <span className="grid size-8 place-items-center rounded-lg bg-electric-50 text-electric">
              <Users className="size-4" />
            </span>
          </div>
          <div className="tabular mt-2 text-[26px] leading-none font-bold">
            {d.slots.confirmed}
            <span className="text-lg text-muted">/{d.slots.contracted}</span>
          </div>
          <Progress className="mt-3" value={d.slots.confirmed} max={d.slots.contracted} />
          <div className="mt-2 flex flex-wrap gap-x-4 text-[12px] text-muted">
            <span>{d.slots.installed} instalados</span>
            <span>{d.slots.active} ativos</span>
            <span>{d.slots.pending} a confirmar/instalar</span>
            <span className={d.slots.noShows ? 'font-semibold text-bad' : ''}>{d.slots.noShows} no-show</span>
            <span>{d.slots.released} vagas liberadas</span>
          </div>
        </Card>
        <Stat
          label="Km acumulados"
          value={d.kmTracking === false ? '—' : num(d.kmTotal)}
          sub={d.kmTracking === false ? 'não incluído no plano' : 'agregado diário por GPS'}
          icon={<Gauge className="size-4" />}
        />
        <Stat label="Dias restantes" value={d.daysRemaining} sub={`de ${d.daysTotal} dias`} icon={<CalendarClock className="size-4" />} tone="teal" />
      </div>

      {d.participation && (
        <Card className="mb-5">
          <CardHeader
            title="Participação"
            subtitle="Quem recebeu a campanha e até onde foi. O estado de cada veículo está na tabela abaixo."
            icon={<Users className="size-4" />}
          />
          <div className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
            {(
              [
                ['Contas notificadas', d.participation.notified],
                ['Inscritas', d.participation.offered],
                ['Não se inscreveram', d.participation.notified - d.participation.offered],
                ['Termos aceites', d.participation.accepted],
                ['Veículos instalados', d.slots.installed],
                ['Veículos a rodar', d.slots.active],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="bg-white p-4">
                <div className="text-[12px] font-semibold text-muted">{label}</div>
                <div className="tabular text-xl font-bold">{num(value)}</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {d.kmTracking === false ? (
        <LockedFeature feature="KM_TRACKING" className="mb-5" brand={brand} />
      ) : (
        <>
          <div className="mb-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <Card>
              <CardHeader
                title="Veículos em circulação"
                subtitle="Última posição com atraso, atualizada a cada minuto. Passe o rato num ponto para ver a matrícula e os km."
                icon={<MapPin className="size-4" />}
                actions={<span className="text-[12px] text-muted">{positions.data?.length ?? 0} ativos</span>}
              />
              <div className="p-3">
                <MapView
                  className="h-[340px]"
                  center={[-9.18, 38.75]}
                  zoom={9.4}
                  points={(positions.data ?? []).map((p) => ({
                    id: p.ref,
                    lat: p.lat,
                    lng: p.lng,
                    color: CAT_COLOR[p.category],
                    tooltip: `${p.plate} · ${num(p.kmTotal)} km`,
                  }))}
                />
              </div>
            </Card>
            <Card>
              <CardHeader title="Quilometragem por matrícula" subtitle={`${num(d.kmTotal)} km no total da campanha`} icon={<Route className="size-4" />} />
              <CardBody className="max-h-[360px] overflow-y-auto">
                {d.kmByPlate.length ? (
                  <BarList data={d.kmByPlate.map((x) => ({ label: x.plate, value: x.km }))} unit="km" />
                ) : (
                  <p className="text-[13px] text-muted">Aparece quando os carros começarem a circular.</p>
                )}
              </CardBody>
            </Card>
          </div>

          <Card className="mb-5">
            <CardHeader title="Quilómetros por dia" subtitle="Soma de todos os veículos da campanha" icon={<Gauge className="size-4" />} />
            <CardBody>
              <ColumnChart data={d.kmByDay.slice(-45).map((x) => ({ x: x.date, y: x.km }))} unit="km" formatX={shortDate} />
            </CardBody>
          </Card>
        </>
      )}

      <div className="mb-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <CampaignVehicles list={cvs.data ?? []} km={d.kmTracking !== false} />
        <Card>
          <CardHeader title="Atividade" subtitle="Instalações, início, término e substituições" />

          <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
            {d.events.map((e, i) => (
              <li key={i} className="flex gap-3 px-5 py-3">
                <span
                  className={`mt-1.5 size-2 shrink-0 rounded-full ${/Released|NoShow|Rejected/.test(e.type) ? 'bg-bad' : /Installed|Started/.test(e.type) ? 'bg-ok' : 'bg-electric'}`}
                />
                <div className="min-w-0">
                  <p className="text-[13px] text-navy">{e.message}</p>
                  <p className="text-[11px] text-muted">{dateTime(e.at)}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="mb-5">
        <CardHeader
          title="Fotografias da instalação"
          subtitle="Escolha a matrícula para ver as fotos do local da aplicação, antes e depois, tiradas pelo instalador."
          icon={<Camera className="size-4" />}
        />
        {d.kmByPlate.some((x) => x.photos) ? (
          <ul className="grid divide-y divide-line sm:grid-cols-2 sm:divide-y-0">
            {d.kmByPlate
              .filter((x) => x.photos)
              .map((x) => (
                <li key={x.plate}>
                  <button
                    className="flex w-full items-center justify-between gap-3 border-line px-5 py-3 text-left hover:bg-surface sm:border-b"
                    onClick={() => setPhotosOf(x.plate)}
                  >
                    <span>
                      <span className="block font-semibold text-navy">{x.plate}</span>
                      <span className="text-[12px] text-muted">
                        {x.photos} fotografias{x.installedAt ? ` · instalado ${dateTime(x.installedAt)}` : ''}
                      </span>
                    </span>
                    <ChevronRight className="size-4 text-muted" />
                  </button>
                </li>
              ))}
          </ul>
        ) : (
          <CardBody>
            <p className="text-[13px] text-muted">As fotografias aparecem depois da instalação.</p>
          </CardBody>
        )}
      </Card>
      {photosOf && <PlatePhotos campaignId={c.id} plate={photosOf} onClose={() => setPhotosOf(null)} />}

      {!brand && d.receipts && (
        <ReceiptsCard
          campaignTitle={campaignName(c)}
          receipts={d.receipts}
          allLink={
            <Link to={`/agency/payments/pay/${c.id}`} className="text-[13px] font-semibold text-electric">
              Abrir em Pagamentos
            </Link>
          }
        />
      )}

      {!!d.damages?.length && (
        <Card className="mb-5">
          <CardHeader
            title="Danos registados na instalação"
            subtitle="Estes registos só seguem para a empresa de publicidade."
            icon={<TriangleAlert className="size-4" />}
          />
          <ul className="divide-y divide-line">
            {d.damages.map((x) => (
              <li key={x.id} className="flex items-center gap-3 px-5 py-3">
                <img src={x.photoUrl} alt="" className="size-16 shrink-0 rounded-md object-cover" />
                <span className="min-w-0 text-[13px]">
                  <span className="font-semibold text-navy">{x.plate}</span> · {x.note}
                  <span className="block text-[12px] text-muted">
                    {x.by} · {dateTime(x.at)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader title="Condições da campanha" />
        <CardBody>
          <CampaignFacts c={c} hideValue={brand} />
        </CardBody>
      </Card>

      <Modal
        open={showContract}
        onClose={() => setShowContract(false)}
        title="Contrato congelado"
        subtitle={c.snapshot ? `Versão ${c.snapshot.version} · ${dateTime(c.snapshot.frozenAt)}` : undefined}
        wide
      >
        {c.snapshot ? (
          <div className="space-y-3">
            <div className="rounded-lg bg-surface p-3 text-[12px]">
              <div className="font-semibold text-muted">SHA-256 dos termos</div>
              <code className="break-all text-navy">{c.snapshot.sha256}</code>
            </div>
            <pre className="max-h-[50vh] overflow-auto rounded-lg bg-navy p-4 text-[12px] leading-relaxed text-white/90">
              {JSON.stringify(c.snapshot.terms, null, 2)}
            </pre>
            <p className="text-[12px] text-muted">
              Cada aceitação de frota ou motorista guarda este hash, IP, user-agent e horário. Qualquer alteração aos termos geraria outro hash.
            </p>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted">
            <TriangleAlert className="size-4" /> Rascunho: os termos ainda não foram congelados.
          </p>
        )}
      </Modal>
    </>
  )
}

function PlatePhotos({ campaignId, plate, onClose }: { campaignId: string; plate: string; onClose: () => void }) {
  const { photos } = usePlatePhotos({ campaignId, plate })
  return (
    <Modal open onClose={onClose} title={`Fotografias de ${plate}`} subtitle="Metadados pessoais removidos desta cópia." wide>
      {photos.isLoading ? (
        <Loading />
      ) : (
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-[12px] font-semibold text-muted">Antes</p>
            <PhotoGrid photos={(photos.data ?? []).filter((x) => x.kind === 'PRE_INSTALL')} showMeta={false} />
          </div>
          <div>
            <p className="mb-2 text-[12px] font-semibold text-muted">Depois</p>
            <PhotoGrid photos={(photos.data ?? []).filter((x) => x.kind === 'POST_INSTALL')} showMeta={false} />
          </div>
        </div>
      )}
    </Modal>
  )
}

function CampaignVehicles({ list, km }: { list: CampaignVehicle[]; km: boolean }) {
  const { search, status, setStatus, found, shown, statuses } = useCampaignVehicles({ list })
  return (
    <Card>
      <CardHeader title="Veículos da campanha" icon={<Car className="size-4" />} />
      {list.length > 3 && (
        <ListToolbar className="mb-0 border-b border-line px-5 py-3">
          <SearchBox value={search.q} onChange={search.setQ} placeholder="Matrícula ou categoria" />
          <FilterSelect
            label="Estado"
            all="Todos os estados"
            value={status}
            onChange={setStatus}
            options={statuses.map((x) => ({ value: x, label: CV_STATUS[x][0], count: found.filter((v) => v.status === x).length }))}
          />
        </ListToolbar>
      )}
      <Table>
        <thead>
          <tr>
            <Th>Matrícula</Th>
            <Th>Categoria</Th>
            <Th>Estado</Th>
            <Th>Instalado</Th>
            <Th className="text-right">Km</Th>
          </tr>
        </thead>
        <tbody>
          {shown.map((v) => (
            <tr key={v.id}>
              <Td className="font-semibold">{v.plate}</Td>
              <Td>{CATEGORY[v.category].label}</Td>
              <Td>
                <StatusBadge map={CV_STATUS} value={v.status} />
              </Td>
              <Td>{v.installedAt ? dateTime(v.installedAt) : '—'}</Td>
              <Td className="tabular text-right">{km ? num(v.kmTotal) : '—'}</Td>
            </tr>
          ))}
          {!shown.length && (
            <tr>
              <Td colSpan={5} className="py-8 text-center text-muted">
                {list.length ? 'Nenhum veículo com esta pesquisa ou filtro.' : 'Ainda sem veículos reservados.'}
              </Td>
            </tr>
          )}
        </tbody>
      </Table>
    </Card>
  )
}
