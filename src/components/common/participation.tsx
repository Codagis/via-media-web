import { uploadToStorage } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CampaignVehicle, DocumentKind, IncidentType, PlatformDocument } from '@/shared/api/types'
import { hasAnyRole, useMe } from '@/shared/auth/session'
import { useNow } from '@/shared/lib/clock'
import { rememberUpload } from '@/shared/lib/fileStore'
import { CV_STATUS, DAMAGE_POLICY, date, dateTime, DOC_KIND, DOC_STATUS, INCIDENT_TYPE, relative, slotIso } from '@/shared/lib/format'
import { toast, useAction } from '@/shared/ui/feedback'
import { ComboBox } from '@/shared/ui/inputs'
import { Badge, Button, Card, cn, Field, Input, Modal, Notice, StatusBadge, Steps, Textarea } from '@/shared/ui/kit'
import { useQueryClient } from '@tanstack/react-query'
import { CircleCheck, CircleX, FileUp, LogOut, ShieldAlert, Siren } from 'lucide-react'
import { useRef, useState } from 'react'

export const TWO_SIDED: DocumentKind[] = ['CERTIFICADO_MATRICULA', 'CARTAO_CIDADAO', 'ID_GERENTE']

export const FILE_ACCEPT = 'image/*,.pdf,.heic,.heif,image/heic,image/heif'

export const HOUR = 3_600_000

export function cvSteps(cv: CampaignVehicle, now: number): Parameters<typeof Steps>[0]['steps'] {
  const slot = Date.parse(slotIso(cv.slot))
  const order = ['RESERVED', 'AWAITING_CONFIRMATION', 'CONFIRMED', 'FINAL_CONFIRMED', 'INSTALLED', 'ACTIVE', 'REMOVED', 'COMPLETED']
  const idx = order.indexOf(cv.status)
  const failedAt =
    idx >= 0
      ? -1
      : cv.status === 'RELEASED'
        ? cv.t48.answer === 'ACCEPTED'
          ? 2
          : 1
        : cv.status === 'NO_SHOW'
          ? cv.t24.answeredAt
            ? 3
            : 2
          : cv.status === 'REJECTED_DAMAGE'
            ? 3
            : 4
  // passo i está feito quando o estado já passou do limiar `doneAt[i]`
  const doneAt = [0, 2, 3, 4, 6, 7]
  const steps = [
    { label: 'Reservado', detail: `Instalação ${date(cv.slot.date)} às ${cv.slot.time}` },
    cv.byFleet
      ? { label: 'Confirmado pela frota', detail: 'Ao enviar o carro para a campanha' }
      : {
          label: 'Confirmação 72h',
          detail: cv.t48.answeredAt
            ? `Respondida ${dateTime(cv.t48.answeredAt)}`
            : cv.t48.sentAt
              ? `Enviada ${relative(cv.t48.sentAt, now)}`
              : `Chega ${relative(new Date(slot - 72 * HOUR).toISOString(), now)}`,
        },
    { label: 'Lembrete 24h', detail: cv.t24.sentAt ? `Enviado ${dateTime(cv.t24.sentAt)}` : `Chega ${dateTime(new Date(slot - 24 * HOUR).toISOString())}` },
    { label: 'Vinil instalado', detail: cv.installedAt ? dateTime(cv.installedAt) : cv.slot.location },
    { label: 'Em campanha', detail: `${cv.kmTotal.toLocaleString('pt-PT')} km registados` },
    { label: 'Concluído', detail: cv.claimDeadline ? `Reclamações até ${date(cv.claimDeadline)}` : undefined },
  ]
  return steps.map((s, i) => {
    if (failedAt >= 0)
      return { ...s, state: i < failedAt ? 'done' : i === failedAt ? 'failed' : 'todo', detail: i === failedAt ? CV_STATUS[cv.status][0] : s.detail }
    const state = i === 0 || idx >= doneAt[i] ? 'done' : idx >= doneAt[i - 1] ? 'current' : 'todo'
    return { ...s, state }
  }) as Parameters<typeof Steps>[0]['steps']
}

export function ParticipationCard({ cv, showPlate = true }: { cv: CampaignVehicle; showPlate?: boolean }) {
  const now = useNow()
  // Na frota quem decide é o gestor: o motorista não aceita, não recusa nem desiste.
  const me = useMe().data
  const fleetDriver = hasAnyRole(me, ['FLEET_DRIVER']) || (!!me && hasAnyRole(me, ['INDEPENDENT_DRIVER']) && cv.orgId !== me.orgId)
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [incidentOpen, setIncidentOpen] = useState(false)
  const inv = [qk.cvs, qk.campaigns, qk.payouts]
  const confirm = useAction((v: { stage: 'T48'; answer: 'ACCEPT' | 'DECLINE' }) => endpoints.confirm(cv.id, v.stage, v.answer), {
    success: (r) => (r.status === 'RELEASED' ? 'Recusa registada: a vaga foi oferecida a outro participante' : 'Participação confirmada'),
    invalidate: inv,
  })
  const slot = Date.parse(slotIso(cv.slot))
  const pendingT48 = cv.status === 'AWAITING_CONFIRMATION'
  const occupying = ['RESERVED', 'AWAITING_CONFIRMATION', 'CONFIRMED', 'FINAL_CONFIRMED', 'INSTALLED', 'ACTIVE'].includes(cv.status)

  return (
    <Card className={cn('p-4', !fleetDriver && pendingT48 && 'border-warn/40 ring-2 ring-warn/10')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          {showPlate && <p className="text-[15px] font-bold text-navy">{cv.plate}</p>}
          <p className="text-[12px] text-muted">
            {cv.vehicleLabel}
            {cv.driverName ? ` · ${cv.driverName}` : ''}
          </p>
        </div>
        <StatusBadge map={CV_STATUS} value={cv.status} />
      </div>

      {fleetDriver && pendingT48 && (
        <Notice tone="blue" className="mt-3">
          O gestor da frota confirma a participação deste veículo. Instalação a {date(cv.slot.date)} às {cv.slot.time} em {cv.slot.location}.
        </Notice>
      )}

      {!fleetDriver && pendingT48 && (
        <div className="mt-3 space-y-3">
          <Notice tone="amber" icon={<ShieldAlert className="size-4" />} title="Confirme a participação (72h antes)">
            Instalação a {date(cv.slot.date)} às {cv.slot.time} em {cv.slot.location}. {DAMAGE_POLICY[cv.damagePolicy ?? 'DO_NOT_APPLY'].rule} Sem resposta até{' '}
            {dateTime(new Date(slot - 48 * HOUR).toISOString())}, perde a vaga.
          </Notice>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              icon={<CircleX className="size-4" />}
              loading={confirm.isPending && confirm.variables?.answer === 'DECLINE'}
              onClick={() => window.confirm('Recusar? A vaga será oferecida a outro participante.') && confirm.mutate({ stage: 'T48', answer: 'DECLINE' })}
            >
              Recusar
            </Button>
            <Button
              variant="success"
              icon={<CircleCheck className="size-4" />}
              loading={confirm.isPending && confirm.variables?.answer === 'ACCEPT'}
              onClick={() => confirm.mutate({ stage: 'T48', answer: 'ACCEPT' })}
            >
              Confirmar
            </Button>
          </div>
        </div>
      )}

      {/* 24 h antes é só um lembrete do local, da data e da hora: não pede resposta. */}
      {cv.status === 'CONFIRMED' && (
        <p className="mt-3 text-[13px] text-muted">Confirmado. O lembrete da instalação chega {relative(new Date(slot - 24 * HOUR).toISOString(), now)}.</p>
      )}

      {cv.status === 'FINAL_CONFIRMED' && (
        <Notice tone="green" className="mt-3">
          Leve o veículo a {cv.slot.location}, {date(cv.slot.date)} às {cv.slot.time}. O instalador tira as fotos na hora.
        </Notice>
      )}

      {occupying && (!fleetDriver || ['INSTALLED', 'ACTIVE'].includes(cv.status)) && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3">
          {!fleetDriver && (
            <button className="inline-flex items-center gap-1 text-[12px] font-semibold text-muted hover:text-bad" onClick={() => setWithdrawOpen(true)}>
              <LogOut className="size-3.5" /> Não posso participar
            </button>
          )}
          {['INSTALLED', 'ACTIVE'].includes(cv.status) && (
            <button className="inline-flex items-center gap-1 text-[12px] font-semibold text-muted hover:text-navy" onClick={() => setIncidentOpen(true)}>
              <Siren className="size-3.5" /> Comunicar incidente
            </button>
          )}
        </div>
      )}

      <WithdrawModal cv={cv} open={withdrawOpen} onClose={() => setWithdrawOpen(false)} />
      <IncidentModal cv={cv} open={incidentOpen} onClose={() => setIncidentOpen(false)} />
    </Card>
  )
}

export function WithdrawModal({ cv, open, onClose }: { cv: CampaignVehicle; open: boolean; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [declaration, setDeclaration] = useState('')
  const [file, setFile] = useState<string | null>(null)
  // Antes da instalação basta o motivo; a meio da campanha é preciso comprovativo ou declaração.
  const midCampaign = !!cv.installedAt
  const w = useAction(() => endpoints.withdraw(cv.id, { reason, attachmentName: file, declaration: declaration || null }), {
    success: 'Desistência comunicada: a administração vai analisar',
    invalidate: [qk.cvs, qk.campaigns],
    onSuccess: onClose,
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Deixar de participar"
      subtitle={`${cv.plate} · ${cv.campaignTitle}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="danger" loading={w.isPending} onClick={() => w.mutate(undefined)}>
            Comunicar desistência
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Notice tone="amber">
          {midCampaign
            ? 'A campanha já está a decorrer: indique o motivo e apresente um comprovativo. Sem prova documental, escreva uma declaração.'
            : 'Indique o motivo da desistência. Antes da instalação não é preciso comprovativo.'}{' '}
          A justificação não impede a suspensão ou o bloqueio da conta se houver motivo.
        </Notice>
        <Field label="Motivo" required>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: avaria no motor, viatura na oficina até dia 10." />
        </Field>
        {midCampaign && (
          <>
            <Field label="Comprovativo (ficheiro, captura de ecrã ou documento)">
              <Input type="file" accept=".pdf,image/*" onChange={(e) => setFile(e.target.files?.[0]?.name ?? null)} />
            </Field>
            <Field label="Declaração escrita (se não tiver comprovativo)">
              <Textarea value={declaration} onChange={(e) => setDeclaration(e.target.value)} placeholder="Declaro que…" />
            </Field>
          </>
        )}
      </div>
    </Modal>
  )
}

export function IncidentModal({ cv, open, onClose }: { cv: CampaignVehicle; open: boolean; onClose: () => void }) {
  const [type, setType] = useState<IncidentType>('DANO_VINIL')
  const [description, setDescription] = useState('')
  const r = useAction(() => endpoints.reportIncident({ campaignVehicleId: cv.id, type, description }), {
    success: 'Incidente comunicado à operação',
    invalidate: [qk.cvs, qk.incidents],
    onSuccess: onClose,
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Comunicar incidente"
      subtitle={`${cv.plate} · ${cv.campaignTitle}`}
      footer={
        <Button loading={r.isPending} onClick={() => r.mutate(undefined)}>
          Enviar
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Tipo">
          <ComboBox
            allowEmpty={false}
            value={type}
            onChange={(v) => setType(v as IncidentType)}
            options={Object.entries(INCIDENT_TYPE).map(([value, label]) => ({ value, label }))}
          />
        </Field>
        <Field label="O que aconteceu?" required>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <p className="text-[12px] text-muted">Acidente, avaria ou imobilização suspendem o veículo na campanha até a operação analisar.</p>
      </div>
    </Modal>
  )
}

export function DocumentsPanel({
  ownerType,
  ownerId,
  kinds,
  docs,
  canUpload = true,
}: {
  ownerType: PlatformDocument['ownerType']
  ownerId: string
  kinds: DocumentKind[]
  docs: PlatformDocument[]
  canUpload?: boolean
}) {
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [kind, setKind] = useState<DocumentKind | null>(null)
  const [busy, setBusy] = useState<DocumentKind | null>(null)
  const [sides, setSides] = useState<{ kind: DocumentKind; front: File | null; back: File | null } | null>(null)
  const latest = (k: DocumentKind) => docs.filter((d) => d.ownerId === ownerId && d.kind === k).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))[0]

  const upload = async (file: File, back?: File, docKind = kind) => {
    if (!docKind) return
    setBusy(docKind)
    try {
      // Guarda os ficheiros neste navegador: a Via Media abre-os em Documentos para conferir.
      rememberUpload(file)
      if (back) rememberUpload(back)
      const { uploadUrl } = await endpoints.documentUploadUrl({ ownerType, ownerId, kind: docKind, fileName: file.name, backFileName: back?.name })
      await uploadToStorage(uploadUrl, file)
      toast.success('Documento enviado', 'A Via Media vai conferir e avisa quando estiver aprovado.')
      qc.invalidateQueries({ queryKey: ['documents'] })
      qc.invalidateQueries({ queryKey: qk.vehicles })
      // a verificação é assíncrona: atualiza quando terminar
      setTimeout(() => {
        qc.invalidateQueries({ queryKey: ['documents'] })
        qc.invalidateQueries({ queryKey: qk.vehicles })
      }, 3000)
    } catch (e) {
      toast.fromError(e)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="divide-y divide-line">
      {sides && (
        <Modal
          open
          onClose={() => setSides(null)}
          title={DOC_KIND[sides.kind]}
          subtitle="Frente e verso: carregue um ficheiro ou tire a fotografia no telemóvel."
          footer={
            <Button
              disabled={!sides.front || !sides.back}
              loading={busy === sides.kind}
              onClick={async () => {
                await upload(sides.front!, sides.back!, sides.kind)
                setSides(null)
              }}
            >
              Enviar
            </Button>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Frente" required>
              <Input type="file" accept={FILE_ACCEPT} onChange={(e) => setSides({ ...sides, front: e.target.files?.[0] ?? null })} />
            </Field>
            <Field label="Verso" required>
              <Input type="file" accept={FILE_ACCEPT} onChange={(e) => setSides({ ...sides, back: e.target.files?.[0] ?? null })} />
            </Field>
          </div>
        </Modal>
      )}
      <input
        ref={input}
        type="file"
        accept={FILE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void upload(f)
          e.target.value = ''
        }}
      />
      {kinds.map((k) => {
        const d = latest(k)
        return (
          <div key={k} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-navy">{DOC_KIND[k]}</p>
              <p className="truncate text-[12px] text-muted">
                {d
                  ? `${d.backFileName ? `${d.fileName} + ${d.backFileName}` : d.fileName} · ${dateTime(d.uploadedAt)}`
                  : TWO_SIDED.includes(k)
                    ? 'Em falta (frente e verso)'
                    : 'Em falta'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {d ? <StatusBadge map={DOC_STATUS} value={d.status} /> : <Badge tone="red">Em falta</Badge>}
              {canUpload && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<FileUp className="size-3.5" />}
                  loading={busy === k}
                  onClick={() => {
                    if (TWO_SIDED.includes(k)) return setSides({ kind: k, front: null, back: null })
                    setKind(k)
                    input.current?.click()
                  }}
                >
                  {d ? 'Substituir' : 'Enviar'}
                </Button>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function ParticipationTimeline({ cv }: { cv: CampaignVehicle }) {
  const now = useNow()
  return <Steps steps={cvSteps(cv, now)} />
}
