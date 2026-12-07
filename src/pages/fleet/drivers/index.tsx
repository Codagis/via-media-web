import { FilterSelect, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { type DriverInput } from '@/shared/api/endpoints'
import type { DriverLookup, Vehicle } from '@/shared/api/types'
import { date, dateTime, formatIban } from '@/shared/lib/format'
import { downloadBlob } from '@/shared/lib/zip'
import { toast } from '@/shared/ui/feedback'
import { ComboBox, NifField, PhoneField } from '@/shared/ui/inputs'
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, Field, Input, Modal, Notice, PageHeader, Table, Td, Textarea, Th } from '@/shared/ui/kit'
import { FileDown, FileSpreadsheet, Link2, Pencil, UserPlus } from 'lucide-react'
import {
  DRIVER_CSV_TEMPLATE,
  IBAN_STATUS,
  INVITE_STATUS,
  useDriverImportModal,
  useDriversPage,
  useEditDriverModal,
  useFleetConnections,
  type DriverRow,
} from './container'
import './style.css'

function ExistingAccount({ found }: { found: DriverLookup }) {
  if (found.kind === 'BLOCKED')
    return (
      <Notice tone="amber" title={found.name}>
        {found.reason}
      </Notice>
    )
  return (
    <Notice tone="blue" title={`Já tem conta na Via Media: ${found.name}`}>
      {found.kind === 'LINK'
        ? 'É motorista independente. Envie o convite: quando aceitar, passa a trabalhar também com a frota, e o contacto e o carro aparecem em Independentes associados. Não precisa de preencher mais nada.'
        : 'Está noutra frota. Envie o convite para mudar: quando aceitar, entra na sua frota com os dados que já tem, e depois atribui-lhe a matrícula. Não precisa de preencher mais nada.'}
    </Notice>
  )
}

function DriverForm({
  value: f,
  onChange,
  errors,
  vehicles,
  creating,
  found,
}: {
  value: DriverInput
  onChange: (v: DriverInput) => void
  errors: Record<string, string>
  vehicles: Vehicle[]
  creating?: boolean
  found?: DriverLookup | null
}) {
  const nif = (
    <NifField
      label="NIF"
      value={f.nif}
      onChange={(v) => onChange({ ...f, nif: v })}
      error={errors.nif}
      hint={
        creating && !found
          ? 'É a chave: se o motorista já tiver conta na Via Media (noutra frota ou como independente), recebe um convite em vez de um cadastro novo.'
          : undefined
      }
      required={creating}
    />
  )
  // NIF de quem já tem conta: o resto vem da conta dele, depois do aceite.
  if (found)
    return (
      <div className="space-y-3">
        {nif}
        <ExistingAccount found={found} />
      </div>
    )
  return (
    <div className="space-y-3">
      {nif}
      <Field label="Nome" error={errors.name} required>
        <Input value={f.name} onChange={(e) => onChange({ ...f, name: e.target.value })} />
      </Field>
      <Field label="E-mail" error={errors.email} required>
        <Input type="email" value={f.email} onChange={(e) => onChange({ ...f, email: e.target.value })} placeholder="motorista@exemplo.pt" />
      </Field>
      <PhoneField label="Telefone" value={f.phone} onChange={(phone) => onChange({ ...f, phone })} error={errors.phone} required />
      <Field
        label={creating ? 'Senha de acesso' : 'Nova senha'}
        error={errors.password}
        hint={
          creating
            ? 'O motorista entra na app com o e-mail e esta senha. Pelo menos 10 caracteres, com letras e números.'
            : 'Só se quiser trocar a senha do motorista. Deixe vazio para manter.'
        }
        required={creating}
      >
        <Input type="password" autoComplete="new-password" value={f.password ?? ''} onChange={(e) => onChange({ ...f, password: e.target.value })} />
      </Field>
      <Field label="Matrícula" error={errors.vehicleId} hint="Escreva ou escolha. Se o carro já tiver motorista, passa a ser este.">
        <ComboBox
          value={f.vehicleId ?? ''}
          onChange={(vehicleId) => onChange({ ...f, vehicleId: vehicleId || null })}
          options={[
            { value: '', label: 'Sem carro atribuído' },
            ...vehicles.map((v) => ({ value: v.id, label: v.plate, hint: `${v.brand} ${v.model}${v.driverName ? ` · ${v.driverName}` : ''}` })),
          ]}
          placeholder="AA-00-AA"
        />
      </Field>
      <Checkbox
        checked={f.ownCar}
        onChange={(ownCar) => onChange({ ...f, ownCar })}
        label="Trabalha com carro próprio"
        description="A frota paga-lhe um valor por mês em cada campanha (indicado em Repasses), no IBAN que ele envia e que a frota valida."
      />
    </div>
  )
}

function FleetConnections() {
  const { data } = useFleetConnections()
  if (!data || (!data.links.length && !data.invites.length)) return null
  return (
    <Card>
      <CardHeader
        title="Independentes associados e convites"
        subtitle="Os independentes associados podem ser convidados para as campanhas da frota; nessas, é a frota que recebe."
        icon={<Link2 className="size-4" />}
      />
      {data.links.length > 0 && (
        <Table>
          <thead>
            <tr>
              <Th>Independente</Th>
              <Th>Carro</Th>
              <Th>Desde</Th>
            </tr>
          </thead>
          <tbody>
            {data.links.map((l) => (
              <tr key={l.userId}>
                <Td className="font-semibold">
                  {l.name}
                  <span className="block text-[12px] font-normal text-muted">{l.email}</span>
                </Td>
                <Td>{l.plate ?? '—'}</Td>
                <Td>{date(l.since)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {data.invites.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {data.invites.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-[13px]">
              <span>
                <span className="font-semibold text-navy">{i.userName}</span>
                <span className="ml-1 text-muted">
                  · {i.kind === 'TRANSFER' ? `mudar de ${i.fromOrgName ?? 'outra frota'}` : 'trabalhar com a frota (independente)'} · {date(i.createdAt)}
                </span>
              </span>
              <Badge tone={INVITE_STATUS[i.status][1]}>{INVITE_STATUS[i.status][0]}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function DriverImportModal({ onClose }: { onClose: () => void }) {
  const { csv, setCsv, result, setResult, run } = useDriverImportModal()
  return (
    <Modal
      open
      onClose={onClose}
      title="Importar motoristas (CSV)"
      wide
      footer={
        result ? (
          <Button onClick={onClose}>Fechar</Button>
        ) : (
          <Button disabled={!csv.trim()} loading={run.isPending} onClick={() => run.mutate()}>
            Importar
          </Button>
        )
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-navy/[0.03] px-3 py-2">
          <p className="text-[13px] text-graphite">Preencha o modelo do CSV (uma linha por motorista) e carregue-o aqui.</p>
          <Button
            size="sm"
            variant="secondary"
            icon={<FileDown className="size-3.5" />}
            onClick={() =>
              downloadBlob(new Blob(['﻿' + DRIVER_CSV_TEMPLATE.replace(/\n/g, '\r\n')], { type: 'text/csv;charset=utf-8' }), 'modelo-motoristas.csv')
            }
          >
            Modelo do CSV
          </Button>
        </div>
        <p className="text-[12px] text-muted">
          Colunas: NIF; nome; e-mail; telefone; matrícula (opcional, de um carro da frota); senha (pelo menos 10 caracteres, com letras e números); carro
          próprio (sim ou não). Quem já tem conta na Via Media fica de fora: cadastre-o pelo NIF para lhe enviar o convite.
        </p>
        <Input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (file) {
              setCsv(await file.text())
              setResult(null)
            }
          }}
        />
        <Field label="Conteúdo do CSV">
          <Textarea
            value={csv}
            onChange={(e) => (setCsv(e.target.value), setResult(null))}
            className="min-h-[140px] font-mono text-[12px]"
            placeholder={DRIVER_CSV_TEMPLATE}
          />
        </Field>
        {result && (
          <Notice
            tone={result.errors.length ? 'amber' : 'green'}
            title={`${result.created} cadastrado${result.created === 1 ? '' : 's'}${result.errors.length ? `, ${result.errors.length} com problemas` : ''}`}
          >
            {result.errors.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {result.errors.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </Notice>
        )}
      </div>
    </Modal>
  )
}

export default function DriversPage() {
  const {
    drivers,
    vehicles,
    invitations,
    f,
    setF,
    errors,
    setErrors,
    contact,
    setContact,
    editing,
    setEditing,
    importing,
    setImporting,
    search,
    kind,
    setKind,
    all,
    matched,
    shown,
    nifOk,
    lookup,
    found,
    create,
    invite,
  } = useDriversPage()
  // Com o NIF completo, a frota fica logo a saber se a pessoa já tem conta (e só vê o nome).
  return (
    <>
      <PageHeader
        title="Motoristas"
        subtitle="Cadastre os motoristas da frota, ligue cada um à matrícula do carro e indique quem trabalha com carro próprio."
        actions={
          <Button variant="secondary" icon={<FileSpreadsheet className="size-4" />} onClick={() => setImporting(true)}>
            Importar CSV
          </Button>
        }
      />
      {importing && <DriverImportModal onClose={() => setImporting(false)} />}
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Motoristas da frota" />
            {all.length > 0 && (
              <ListToolbar className="mb-0 border-b border-line px-5 py-3">
                <SearchBox value={search.q} onChange={search.setQ} placeholder="Nome, e-mail, telefone ou matrícula" />
                <FilterSelect
                  searchable
                  label="Veículo"
                  all="Todos os motoristas"
                  value={kind}
                  onChange={setKind}
                  options={[
                    { value: 'WITH_CAR', label: 'Com veículo', count: matched.filter((d) => !!d.vehicle).length },
                    { value: 'NO_CAR', label: 'Sem veículo', count: matched.filter((d) => !d.vehicle).length },
                    { value: 'OWN_CAR', label: 'Carro próprio', count: matched.filter((d) => d.ownCar).length },
                  ]}
                />
              </ListToolbar>
            )}
            {all.length > 0 && !shown.length ? (
              <NoResults
                card={false}
                onClear={() => {
                  search.setQ('')
                  setKind('')
                }}
              />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Nome</Th>
                    <Th>Contacto</Th>
                    <Th>Veículo</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((d) => (
                    <tr key={d.id} className="cursor-pointer hover:bg-surface" onClick={() => setEditing(d)}>
                      <Td className="font-semibold">
                        {d.name}
                        {d.ownCar && (
                          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] font-normal text-muted">
                            Carro próprio
                            {d.ibanStatus && <Badge tone={IBAN_STATUS[d.ibanStatus][1]}>{IBAN_STATUS[d.ibanStatus][0]}</Badge>}
                          </span>
                        )}
                      </Td>
                      <Td className="text-[13px]">
                        {d.email}
                        <span className="block text-muted">{d.phone}</span>
                      </Td>
                      <Td>{d.vehicle?.plate ?? <span className="text-muted">—</span>}</Td>
                      <Td className="text-right">
                        <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(d)}>
                          Editar
                        </Button>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
          <FleetConnections />
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Cadastrar motorista" icon={<UserPlus className="size-4" />} />
            <CardBody className="space-y-3">
              <DriverForm value={f} onChange={setF} errors={errors} vehicles={vehicles.data ?? []} creating found={found} />
              <Button
                block
                disabled={found?.kind === 'BLOCKED' || (nifOk && lookup.isLoading)}
                loading={create.isPending}
                onClick={() => create.mutate(undefined, { onError: (e) => setErrors((e as { fieldErrors?: Record<string, string> }).fieldErrors ?? {}) })}
              >
                {found?.kind === 'TRANSFER' ? 'Enviar convite para mudar de frota' : found?.kind === 'LINK' ? 'Enviar convite' : 'Cadastrar'}
              </Button>
            </CardBody>
          </Card>
          <Card>
            <CardHeader
              title="Ou peça ao motorista para se cadastrar"
              icon={<Link2 className="size-4" />}
              subtitle="Link de uso único, válido 72 h. Envie por e-mail, ou copie e envie como preferir (WhatsApp, por exemplo)."
            />
            <CardBody className="space-y-3">
              <Field label="E-mail do motorista" hint="Vazio: só cria o link para copiar.">
                <Input type="email" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="motorista@exemplo.pt" />
              </Field>
              <Button block variant="secondary" loading={invite.isPending} onClick={() => invite.mutate(undefined)}>
                {contact.trim() ? 'Enviar por e-mail' : 'Criar link para copiar'}
              </Button>
            </CardBody>
          </Card>
          {!!invitations.data?.length && (
            <Card>
              <CardHeader title="Convites" />
              <ul className="divide-y divide-line">
                {invitations.data.map((i) => (
                  <li key={i.id} className="px-5 py-3 text-[13px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold">{i.contact || 'Link para copiar'}</span>
                      <Badge tone={i.status === 'PENDING' ? 'blue' : i.status === 'ACCEPTED' ? 'green' : 'neutral'}>
                        {i.status === 'PENDING' ? 'Pendente' : i.status === 'ACCEPTED' ? 'Aceite' : 'Expirado'}
                      </Badge>
                    </div>
                    <button
                      className="mt-1 flex items-center gap-1 text-[12px] text-electric"
                      onClick={() => {
                        void navigator.clipboard?.writeText(i.link)
                        toast.success('Link copiado')
                      }}
                    >
                      <Link2 className="size-3.5" /> Copiar link · expira {dateTime(i.expiresAt)}
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
      {editing && (
        <EditDriverModal driver={drivers.data?.find((d) => d.id === editing.id) ?? editing} vehicles={vehicles.data ?? []} onClose={() => setEditing(null)} />
      )}
    </>
  )
}

function EditDriverModal({ driver, vehicles, onClose }: { driver: DriverRow; vehicles: Vehicle[]; onClose: () => void }) {
  const { f, setF, errors, setErrors, note, setNote, save, decide } = useEditDriverModal({ driver, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      title={`Editar ${driver.name}`}
      footer={
        <Button
          loading={save.isPending}
          onClick={() => save.mutate(undefined, { onError: (e) => setErrors((e as { fieldErrors?: Record<string, string> }).fieldErrors ?? {}) })}
        >
          Guardar
        </Button>
      }
    >
      <div className="space-y-4">
        <DriverForm value={f} onChange={setF} errors={errors} vehicles={vehicles} />
        {driver.ownCar && (
          <div className="rounded-[12px] border border-line p-4">
            <p className="text-sm font-bold">IBAN dos repasses</p>
            {driver.iban ? (
              <>
                <p className="tabular mt-1 text-sm">{formatIban(driver.iban)}</p>
                <p className="text-[12px] text-muted">Comprovativo: {driver.ibanProofName}</p>
                {driver.ibanStatus && (
                  <div className="mt-2">
                    <Badge tone={IBAN_STATUS[driver.ibanStatus][1]}>{IBAN_STATUS[driver.ibanStatus][0]}</Badge>
                  </div>
                )}
                {driver.ibanStatus === 'PENDING' && (
                  <div className="mt-3 space-y-2">
                    <Notice tone="neutral">Confira se o IBAN escrito é o mesmo do comprovativo bancário.</Notice>
                    <Field label="Motivo, se recusar">
                      <Input value={note} onChange={(e) => setNote(e.target.value)} />
                    </Field>
                    <div className="flex gap-2">
                      <Button size="sm" loading={decide.isPending && decide.variables} onClick={() => decide.mutate(true)}>
                        Validar
                      </Button>
                      <Button size="sm" variant="danger" loading={decide.isPending && !decide.variables} onClick={() => decide.mutate(false)}>
                        Recusar
                      </Button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="mt-1 text-[13px] text-muted">O motorista ainda não enviou o IBAN. Ele envia-o na app, em Dados.</p>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
