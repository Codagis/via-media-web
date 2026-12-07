import { DriverDataFields } from '@/components/common/DriverDataFields'
import { DocumentsPanel } from '@/components/common/participation'
import { IbanCard } from '@/components/common/payments'
import { VehicleFields } from '@/components/common/VehicleFields'
import { ApiError } from '@/shared/api/client'
import type { DriverProfile } from '@/shared/api/types'
import { categoryNames, date, formatIban, money } from '@/shared/lib/format'
import { Choice, IbanField, NifField } from '@/shared/ui/inputs'
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, Field, FileField, Loading, Modal, Notice, Textarea } from '@/shared/ui/kit'
import { ArrowRightLeft, Car, HandCoins, Pencil } from 'lucide-react'
import { CHANGE_TARGET, DRIVER_IBAN, useBecomeIndependentModal, useChangeRequestCard, useDriverData, useOwnCarCard, useProfileForm } from './container'
import './style.css'

function ProfileForm({ initial }: { initial: DriverProfile }) {
  const { independent, f, setF, errors, setErrors, save } = useProfileForm({ initial })
  return (
    <Card>
      <CardHeader
        title="Os meus dados"
        subtitle={independent ? 'Usados na sua conta e nos recibos verdes.' : 'O gestor da frota usa estes contactos para falar consigo.'}
      />
      <CardBody>
        <DriverDataFields value={f} onChange={setF} errors={errors} showNif={independent} />
        <Button
          block
          className="mt-4"
          loading={save.isPending}
          onClick={() => save.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}
        >
          Guardar dados
        </Button>
      </CardBody>
    </Card>
  )
}

function ChangeRequestCard() {
  const { request, conversion, becoming, setBecoming, setTarget, note, setNote, send } = useChangeRequestCard()
  if (conversion.data)
    return (
      <Card>
        <CardHeader title="Passagem a motorista independente" icon={<ArrowRightLeft className="size-4" />} />
        <CardBody>
          <Notice tone="blue" title={`Marcada para ${date(conversion.data.until)}`}>
            O seu carro está em "{conversion.data.campaignTitle}". No fim da campanha, a conta passa a independente e o carro vai consigo. A frota já foi
            avisada.
          </Notice>
        </CardBody>
      </Card>
    )
  return (
    <Card>
      <CardHeader title="Mudou de situação?" subtitle="Passou a ter carro próprio, ou abriu empresa." icon={<ArrowRightLeft className="size-4" />} />
      <CardBody className="space-y-3">
        <Button block icon={<Car className="size-4" />} onClick={() => setBecoming(true)}>
          Passei a motorista independente
        </Button>
        <p className="text-[12px] text-muted">Completa os dados que faltam e a conta muda logo. A Via Media valida os dados, como em qualquer cadastro.</p>
        {becoming && <BecomeIndependentModal onClose={() => setBecoming(false)} />}
        {request?.status === 'PENDING' ? (
          <Notice tone="blue" title="Pedido em análise">
            {CHANGE_TARGET[request.target]}.
          </Notice>
        ) : (
          <>
            {request?.status === 'DONE' && (
              <Notice tone="green" title="Último pedido tratado">
                {request.resolution}
              </Notice>
            )}
            <details className="rounded-[10px] border border-line px-3 py-2">
              <summary className="cursor-pointer text-[13px] font-semibold text-electric">Abri uma empresa (frota)</summary>
              <div className="mt-3 space-y-3">
                <Field label="Observações (opcional)">
                  <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: nome da empresa e quantos carros" />
                </Field>
                <Button
                  block
                  variant="secondary"
                  loading={send.isPending}
                  onClick={() => {
                    setTarget('FLEET')
                    send.mutate(undefined)
                  }}
                >
                  Pedir à Via Media
                </Button>
              </div>
            </details>
          </>
        )}
      </CardBody>
    </Card>
  )
}

function BecomeIndependentModal({ onClose }: { onClose: () => void }) {
  const { vehicle, f, setF, errors, setErrors, nif, bring, save } = useBecomeIndependentModal({ onClose })
  // Motorista com carro próprio na frota: o carro que conduz é o dele, e pode levá-lo.
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title="Passar a motorista independente"
      subtitle="Recebe diretamente da Via Media e emite o seu recibo verde. Os dados pessoais ficam como estão."
      footer={
        <Button loading={save.isPending} onClick={() => save.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })}>
          Passar a independente
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <NifField label="NIF" value={nif} onChange={(v) => setF((x) => ({ ...x, nif: v }))} error={errors.nif} required />
          <Field label="Regime de IVA" error={errors.vatRegime} required>
            <Choice
              ariaLabel="Regime de IVA"
              className="w-full [&>button]:flex-1"
              value={f.vatRegime}
              onChange={(vatRegime) => setF((x) => ({ ...x, vatRegime }))}
              options={[
                { value: 'EXEMPT', label: 'Isento de IVA' },
                { value: 'NORMAL', label: 'Regime normal' },
              ]}
            />
          </Field>
          <IbanField label="IBAN" value={f.iban} onChange={(iban) => setF((x) => ({ ...x, iban }))} error={errors.iban} required />
          <FileField
            label="Comprovativo bancário"
            value={f.ibanProofName}
            onChange={(ibanProofName) => setF((x) => ({ ...x, ibanProofName }))}
            error={errors.ibanProofName}
            required
          />
        </div>
        {vehicle && (
          <Checkbox
            checked={f.bringOwnCar}
            onChange={(bringOwnCar) => setF((x) => ({ ...x, bringOwnCar }))}
            label={`Levar o meu carro ${vehicle.plate}`}
            description={`${vehicle.brand} ${vehicle.model}: sai da frota e fica na sua conta. Se estiver numa campanha, a passagem fica para o fim dela.`}
          />
        )}
        {!bring && (
          <div>
            <p className="mb-3 text-sm font-semibold text-navy">O seu carro</p>
            <VehicleFields value={f.vehicle} onChange={(v) => setF((x) => ({ ...x, vehicle: v }))} errors={errors} />
          </div>
        )}
        <Notice tone="blue">A frota é avisada. Os carros da frota que conduzia ficam sem motorista, para a frota atribuir outro.</Notice>
      </div>
    </Modal>
  )
}

export default function DriverData() {
  const { me, independent, profile, docs, vehicles } = useDriverData()
  if (!me || profile.isLoading) return <Loading />
  const vehicle = vehicles.data?.[0]
  return (
    <div className="space-y-4">
      {profile.data && <ProfileForm initial={profile.data} />}
      {!independent && <OwnCarCard />}
      {!independent && <ChangeRequestCard />}
      {independent && <IbanCard compact />}
      {independent && (
        <Card>
          <CardHeader title="Os meus documentos" subtitle="Conferidos pela Via Media" />
          <CardBody className="py-1">
            <DocumentsPanel ownerType="USER" ownerId={me.id} kinds={['CARTAO_CIDADAO']} docs={docs.data ?? []} />
          </CardBody>
        </Card>
      )}
      {independent && vehicle && (
        <Card>
          <CardHeader
            title={`Viatura ${vehicle.plate}`}
            subtitle={`${vehicle.brand} ${vehicle.model} ${vehicle.year} · faz ${categoryNames(vehicle.categories)}`}
          />
          <CardBody className="py-1">
            <DocumentsPanel ownerType="VEHICLE" ownerId={vehicle.id} kinds={['CERTIFICADO_MATRICULA']} docs={docs.data ?? []} />
          </CardBody>
        </Card>
      )}
    </div>
  )
}

function OwnCarCard() {
  const { open, setOpen, iban, setIban, proofName, setProofName, errors, setErrors, save, a } = useOwnCarCard()
  if (!a?.ownCar) return null
  return (
    <Card>
      <CardHeader
        title="Carro próprio"
        subtitle="Em cada campanha, a frota paga-lhe um valor por mês, no IBAN que ela valida."
        icon={<HandCoins className="size-4" />}
      />
      <CardBody className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-muted">IBAN</p>
            <p className="tabular text-[15px] font-semibold break-all text-navy">{formatIban(a.iban)}</p>
            {a.ibanStatus && <Badge tone={DRIVER_IBAN[a.ibanStatus][1]}>{DRIVER_IBAN[a.ibanStatus][0]}</Badge>}
            {a.ibanStatus === 'REJECTED' && a.ibanNote && <p className="mt-1 text-[12px] text-bad">{a.ibanNote}</p>}
          </div>
          <Button
            size="sm"
            variant="secondary"
            icon={<Pencil className="size-3.5" />}
            onClick={() => {
              setIban('')
              setProofName('')
              setErrors({})
              setOpen(true)
            }}
          >
            {a.iban ? 'Alterar' : 'Indicar'}
          </Button>
        </div>
        {a.payments && a.payments.length > 0 && (
          <div>
            <p className="mb-1 text-[12px] font-semibold text-muted">Repasses</p>
            <ul className="divide-y divide-line rounded-[10px] border border-line text-[13px]">
              {a.payments.map((x) => (
                <li key={x.key} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{x.campaignTitle}</span>
                    <span className="text-[12px] text-muted">
                      {new Date(`${x.month}-01T12:00:00Z`).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="tabular block font-semibold">{x.amount == null ? 'Por indicar' : money(x.amount)}</span>
                    <Badge tone={x.paidAt ? 'green' : 'neutral'}>{x.paidAt ? 'Pago' : 'Por pagar'}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={a.iban ? 'Alterar IBAN' : 'Indicar IBAN'}
        footer={
          <Button loading={save.isPending} onClick={() => save.mutate(undefined, { onError: (e) => e instanceof ApiError && setErrors(e.fieldErrors) })}>
            Enviar à frota
          </Button>
        }
      >
        <div className="space-y-4">
          <IbanField label="IBAN" value={iban} onChange={setIban} error={errors.iban} required />
          <FileField label="Comprovativo bancário" value={proofName} onChange={setProofName} error={errors.proofName} required />
          <Notice tone="neutral">Depois de enviar, o IBAN fica pendente de aprovação até a frota conferir o comprovativo.</Notice>
        </div>
      </Modal>
    </Card>
  )
}
