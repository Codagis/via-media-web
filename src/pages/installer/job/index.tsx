import type { InstallerJob } from '@/shared/api/types'
import { DAMAGE_POLICY, VINYL_SIZE, applicationAngles, applicationText, categoryNames, date, dateTime, hasExterior } from '@/shared/lib/format'
import { CameraCapture } from '@/shared/native/CameraCapture'
import { ANGLE_LABEL } from '@/shared/native/proof'
import { PhotoGrid, confirmAction } from '@/shared/ui/feedback'
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, Field, Loading, Notice, Textarea } from '@/shared/ui/kit'
import { Camera, CheckCheck, UserX } from 'lucide-react'
import { Link } from 'react-router'
import { CHECKLIST, useJobDetail } from './container'
import './style.css'

export default function JobDetail() {
  const {
    isLoading,
    check,
    setCheck,
    damage,
    setDamage,
    camera,
    setCamera,
    note,
    setNote,
    removalBefore,
    setRemovalBefore,
    job,
    before,
    complete,
    addDamage,
    reject,
    noShow,
    removal,
  } = useJobDetail()
  if (isLoading) return <Loading />
  if (!job) return <Notice tone="neutral">Trabalho não encontrado ou já concluído.</Notice>
  const cv = job.campaignVehicle
  const angles = applicationAngles(job.campaign.applicationTypes)
  const beforeDone = job.photos.some((p) => p.kind === 'PRE_INSTALL')
  const canApplyWithDamage = job.campaign.damagePolicy === 'INSTALLER_DECIDES'
  const hasDamage = damage || cv.damages.length > 0
  const blockedByDamage = hasDamage && !(canApplyWithDamage && cv.damages.length > 0)
  // As regras que a empresa de publicidade escreveu na campanha entram na verificação.
  const checklist: [string, string, string][] = [
    ...CHECKLIST,
    ...job.campaign.installRules.map((r, i): [string, string, string] => [`rule${i}`, r, 'Regra desta campanha']),
  ]
  const allChecked = checklist.every(([k]) => check[k])
  const wrap = { color: job.campaign.brandColor, text: job.campaign.advertiserName.split(/[ ,]/)[0] }

  return (
    <div className="space-y-4">
      <Link
        to={`/installer${job.done ? '/done' : ''}/empresa/${job.campaign.agencyOrgId}/campanha/${job.campaign.id}`}
        className="text-[13px] font-semibold text-electric"
      >
        ← Matrículas
      </Link>
      <Card className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xl font-bold">{cv.plate}</p>
            <p className="text-[13px] text-muted">
              {cv.vehicleLabel} · {categoryNames([cv.category])}
            </p>
          </div>
          <Badge tone="blue">{job.type === 'INSTALL' ? 'Instalação' : 'Remoção'}</Badge>
        </div>
        <div className="mt-3 grid gap-1 text-[13px]">
          <span>
            <strong>{job.campaign.advertiserName.split(',')[0]}</strong> — {job.campaign.title}
          </span>
          <span className="text-muted">
            {hasExterior(job.campaign.applicationTypes)
              ? `${applicationText(job.campaign)} · vinil ${VINYL_SIZE[job.campaign.vinylSize].toLowerCase()}`
              : applicationText(job.campaign)}
          </span>
          <span className="text-muted">
            {date(job.scheduled.date)} às {job.scheduled.time} · {job.scheduled.location}
          </span>
          {cv.driverName && <span className="text-muted">Motorista: {cv.driverName}</span>}
        </div>
      </Card>

      {job.type === 'INSTALL' && job.done && (
        <Card>
          <CardHeader title="Registo" />
          <CardBody className="space-y-3">
            <p className="text-[13px] text-muted">
              {cv.installedAt
                ? `Instalado ${dateTime(cv.installedAt)}`
                : cv.status === 'NO_SHOW'
                  ? 'O carro não compareceu à instalação.'
                  : 'Não instalado por dano.'}
            </p>
            <div>
              <p className="mb-1.5 text-[12px] font-semibold text-muted">Antes</p>
              <PhotoGrid photos={job.photos.filter((p) => p.kind === 'PRE_INSTALL')} columns={2} />
            </div>
            <div>
              <p className="mb-1.5 text-[12px] font-semibold text-muted">Depois</p>
              <PhotoGrid photos={job.photos.filter((p) => p.kind === 'POST_INSTALL')} columns={2} />
            </div>
            {cv.damages.length > 0 && <DamageList damages={cv.damages} />}
          </CardBody>
        </Card>
      )}

      {job.type === 'INSTALL' && !job.done && (
        <>
          {/* No topo: é a primeira coisa a decidir quando o carro não aparece. */}
          <Button
            block
            variant="dangerSoft"
            icon={<UserX className="size-4" />}
            loading={noShow.isPending}
            onClick={async () =>
              (await confirmAction({ title: `Dar baixa de ${cv.plate} por falta de comparecimento?`, confirmLabel: 'Dar baixa', danger: true })) &&
              noShow.mutate(undefined)
            }
          >
            O carro não compareceu
          </Button>
          <Card>
            <CardHeader title="Condições da campanha" subtitle="Confira antes de aplicar o vinil" />
            <CardBody>
              <p className="text-[13px] text-graphite">{job.campaign.conditions}</p>
            </CardBody>
          </Card>
          <Card>
            <CardHeader
              title="Verificação antes de aplicar"
              actions={
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<CheckCheck className="size-3.5" />}
                  onClick={() => setCheck(Object.fromEntries(checklist.map(([k]) => [k, true])))}
                >
                  Selecionar tudo
                </Button>
              }
            />
            <CardBody className="space-y-2">
              {checklist.map(([k, label, hint]) => (
                <Checkbox key={k} checked={!!check[k]} onChange={(v) => setCheck((c) => ({ ...c, [k]: v }))} label={label} description={hint} />
              ))}
            </CardBody>
          </Card>
          <Card className="p-4">
            <Checkbox
              checked={hasDamage}
              onChange={(v) => !cv.damages.length && setDamage(v)}
              label="Há dano na área de aplicação"
              description={DAMAGE_POLICY[job.campaign.damagePolicy].rule}
            />
            {hasDamage && (
              <div className="mt-3 space-y-3">
                {cv.damages.length > 0 && <DamageList damages={cv.damages} />}
                <Field label={cv.damages.length ? 'Tem outro dano? Descreva e fotografe' : 'Descrição do dano'}>
                  <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: amassado na porta esquerda" />
                </Field>
                <Button block variant="secondary" icon={<Camera className="size-4" />} disabled={note.trim().length < 3} onClick={() => setCamera('damage')}>
                  Fotografar e registar o dano
                </Button>
                <p className="text-[12px] text-muted">Os danos e as fotos seguem só para a empresa de publicidade.</p>
                {cv.damages.length > 0 && (
                  <Button
                    block
                    variant="danger"
                    loading={reject.isPending}
                    onClick={async () =>
                      (await confirmAction({ title: 'Dar baixa sem aplicar o vinil?', confirmLabel: 'Dar baixa', danger: true })) && reject.mutate(undefined)
                    }
                  >
                    Não aplicar o vinil
                  </Button>
                )}
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Fotos do local da aplicação" subtitle={`${angles.map((a) => ANGLE_LABEL[a]).join(', ')}. Só pela câmara, na hora.`} />
            <CardBody className="space-y-2">
              <Button
                block
                variant={beforeDone ? 'secondary' : 'primary'}
                icon={<Camera className="size-4" />}
                disabled={beforeDone}
                onClick={() => setCamera('before')}
              >
                {beforeDone ? '✓ Fotos antes da instalação' : '1. Fotos antes da instalação'}
              </Button>
              <Button block icon={<Camera className="size-4" />} disabled={!beforeDone || !allChecked || blockedByDamage} onClick={() => setCamera('after')}>
                2. Vinil aplicado · fotos depois
              </Button>
              {beforeDone && !allChecked && <p className="text-[12px] text-muted">Complete a verificação para poder confirmar a instalação.</p>}
            </CardBody>
          </Card>
        </>
      )}

      {job.type === 'REMOVAL' && !job.done && (
        <Card>
          <CardHeader title="Remoção do vinil" subtitle="Fotos antes e depois comprovam o estado da viatura após a retirada" />
          <CardBody className="space-y-3">
            {job.campaign.removalConditions && <p className="text-[13px] text-graphite">{job.campaign.removalConditions}</p>}
            <Button block variant={removalBefore ? 'secondary' : 'primary'} icon={<Camera className="size-4" />} onClick={() => setCamera('removal-before')}>
              {removalBefore ? '✓ Foto antes da remoção' : '1. Foto antes da remoção'}
            </Button>
            <Button block icon={<Camera className="size-4" />} disabled={!removalBefore} onClick={() => setCamera('removal-after')}>
              2. Fotos depois da remoção e concluir
            </Button>
          </CardBody>
        </Card>
      )}
      {job.type === 'REMOVAL' && job.done && (
        <Notice tone="green">Remoção concluída.{cv.claimDeadline ? ` Reclamações até ${date(cv.claimDeadline)}.` : ''}</Notice>
      )}

      <CameraCapture
        open={camera === 'before'}
        onClose={() => setCamera(null)}
        angles={angles}
        title="Antes da instalação"
        subtitle={cv.plate}
        plate={cv.plate}
        busy={before.isPending}
        onDone={(p) => before.mutateAsync(p)}
      />
      <CameraCapture
        open={camera === 'after'}
        onClose={() => setCamera(null)}
        angles={angles}
        title="Depois da instalação"
        subtitle={cv.plate}
        plate={cv.plate}
        demoWrap={wrap}
        busy={complete.isPending}
        onDone={(p) => complete.mutateAsync(p)}
      />
      <CameraCapture
        open={camera === 'damage'}
        onClose={() => setCamera(null)}
        angles={['DETALHE']}
        title="Fotografar o dano"
        subtitle={note}
        plate={cv.plate}
        demoDamage
        busy={addDamage.isPending}
        onDone={(p) => addDamage.mutateAsync(p)}
      />
      <CameraCapture
        open={camera === 'removal-before'}
        onClose={() => setCamera(null)}
        angles={['LATERAL_ESQ']}
        title="Antes da remoção"
        plate={cv.plate}
        demoWrap={wrap}
        onDone={(p) => {
          setRemovalBefore(p)
          setCamera(null)
        }}
      />
      <CameraCapture
        open={camera === 'removal-after'}
        onClose={() => setCamera(null)}
        angles={['LATERAL_ESQ', 'LATERAL_DIR']}
        title="Depois da remoção"
        plate={cv.plate}
        busy={removal.isPending}
        onDone={(p) => removal.mutateAsync(p)}
      />
    </div>
  )
}

function DamageList({ damages }: { damages: InstallerJob['campaignVehicle']['damages'] }) {
  return (
    <ul className="space-y-2">
      {damages.map((x) => (
        <li key={x.id} className="flex items-center gap-3 rounded-lg border border-line p-2">
          <img src={x.photoUrl} alt="" className="size-14 shrink-0 rounded-md object-cover" />
          <span className="min-w-0 text-[13px] text-graphite">{x.note}</span>
        </li>
      ))}
    </ul>
  )
}
