import { LockedFeature } from '@/components/agency/plan'
import { FilterSelect, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { dateTime } from '@/shared/lib/format'
import { NifField, PhoneField } from '@/shared/ui/inputs'
import { Button, Card, CardBody, CardHeader, Empty, ErrorBox, Field, Input, Loading, Modal, Notice, PageHeader } from '@/shared/ui/kit'
import { Copy, Search, Unlink, Wrench } from 'lucide-react'
import { Controller } from 'react-hook-form'
import { useAddInstaller, useInstallersPage, type CreatedInvite } from './container'
import './style.css'

export default function InstallersPage() {
  const { has, list, search, show, setShow, linked, invites, any, shown, clear, removing, setRemoving, remove } = useInstallersPage()
  if (!has('INSTALLERS'))
    return (
      <>
        <PageHeader title="Instaladores" subtitle="As empresas que instalam e removem o vinil nas suas campanhas." />
        <LockedFeature feature="INSTALLERS" />
      </>
    )
  return (
    <>
      <PageHeader
        title="Instaladores"
        subtitle="As empresas que instalam e removem o vinil nas suas campanhas. Elas veem as campanhas, as matrículas e os horários."
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-5">
          {any && (
            <ListToolbar className="mb-0">
              <SearchBox value={search.q} onChange={search.setQ} placeholder="Nome, NIF, e-mail ou responsável" />
              <FilterSelect
                label="Estado"
                all="Todos os estados"
                value={show}
                onChange={setShow}
                options={[
                  { value: 'ativos', label: 'Ativos', count: linked.length },
                  { value: 'por-ativar', label: 'Por ativar', count: invites.length },
                ]}
              />
            </ListToolbar>
          )}
          {list.isError ? (
            <Card className="space-y-3 p-5">
              <ErrorBox error={list.error} />
              <Button size="sm" variant="secondary" onClick={() => void list.refetch()}>
                Tentar de novo
              </Button>
            </Card>
          ) : !list.data ? (
            <Card>
              <Loading />
            </Card>
          ) : !any ? (
            <Card>
              <Empty title="Ainda sem instaladores" icon={<Wrench className="size-5" />}>
                Adicione o primeiro pelo NIF, em «Adicionar instalador».
              </Empty>
            </Card>
          ) : !shown ? (
            <NoResults onClear={clear} />
          ) : (
            <>
              {show !== 'por-ativar' && linked.length > 0 && (
                <Card>
                  <CardHeader title="Trabalham consigo" icon={<Wrench className="size-4" />} />
                  <ul className="divide-y divide-line">
                    {linked.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[13px]">
                        <span className="min-w-0">
                          <span className="block font-semibold text-navy">{o.name}</span>
                          <span className="text-muted">
                            NIF {o.nif} · {o.users.join(', ') || 'Sem pessoas com conta'}
                          </span>
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Remover ${o.name}`}
                          icon={<Unlink className="size-3.5" />}
                          onClick={() => setRemoving(o)}
                        >
                          Remover
                        </Button>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              {show !== 'ativos' && invites.length > 0 && (
                <Card>
                  <CardHeader title="Por ativar" subtitle="O responsável ativa a conta pelo link do convite, válido 7 dias." />
                  <ul className="divide-y divide-line">
                    {invites.map((i) => (
                      <li key={i.id} className="px-5 py-3 text-[13px]">
                        <span className="block font-semibold text-navy">{i.companyName}</span>
                        <span className="block text-muted">
                          NIF {i.nif} · {i.name} · {i.email}
                        </span>
                        <span className="text-[12px] text-muted">
                          Convidado por {i.createdByName} · expira {dateTime(i.expiresAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}
        </div>
        <AddInstaller />
      </div>
      <Modal
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Remover ${removing?.name ?? ''}?`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoving(null)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={remove.isPending} onClick={() => removing && remove.mutate(removing)}>
              Remover ligação
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-graphite">
          Deixa de trabalhar com a sua empresa. A conta dele e as ligações a outras empresas mantêm-se, e pode voltar a adicioná-lo pelo NIF.
        </p>
      </Modal>
    </>
  )
}

function AddInstaller() {
  const { form, errors, existing, searching, lookupError, add, submit, created, closeCreated, copy } = useAddInstaller()
  const { control, register } = form
  if (created) return <InviteCreated created={created} onCopy={() => void copy()} onClose={closeCreated} />
  return (
    <Card className="self-start">
      <CardHeader title="Adicionar instalador" icon={<Search className="size-4" />} subtitle="Comece pelo NIF do instalador." />
      <CardBody>
        <form noValidate onSubmit={submit} className="space-y-3">
          <Controller
            control={control}
            name="nif"
            render={({ field }) => <NifField label="NIF do instalador" value={field.value} onChange={field.onChange} error={errors.nif?.message} required />}
          />
          {lookupError && <ErrorBox error={lookupError} />}
          {existing ? (
            <>
              <Notice tone={existing.linked ? 'neutral' : 'blue'} title={existing.name}>
                {existing.linked ? 'Já trabalha consigo.' : 'Já tem conta na Via Media. Ao associar, passa a trabalhar também com a sua empresa.'}
              </Notice>
              {!existing.linked && (
                <Button type="submit" block loading={add.isPending}>
                  Associar a {existing.name}
                </Button>
              )}
            </>
          ) : (
            <>
              <Field label="Nome do instalador ou da empresa" error={errors.companyName?.message} required>
                <Input {...register('companyName')} aria-invalid={!!errors.companyName} />
              </Field>
              <Field label="Responsável" error={errors.name?.message} required>
                <Input {...register('name')} aria-invalid={!!errors.name} />
              </Field>
              <Field label="E-mail do responsável" hint="É com este e-mail que entra na plataforma." error={errors.email?.message} required>
                <Input type="email" {...register('email')} aria-invalid={!!errors.email} />
              </Field>
              <Controller
                control={control}
                name="phone"
                render={({ field }) => <PhoneField label="Telefone" value={field.value} onChange={field.onChange} error={errors.phone?.message} required />}
              />
              <Button type="submit" block loading={add.isPending} disabled={searching}>
                Criar convite
              </Button>
              <p className="text-[12px] text-muted">Recebe um link para enviar ao instalador. A conta dele não precisa de validação da Via Media.</p>
            </>
          )}
        </form>
      </CardBody>
    </Card>
  )
}

export function InviteCreated({ created, onCopy, onClose }: { created: CreatedInvite; onCopy: () => void; onClose: () => void }) {
  return (
    <Card className="self-start">
      <CardHeader title="Convite criado" subtitle={`${created.invite.companyName} · expira ${dateTime(created.invite.expiresAt)}`} />
      <CardBody className="space-y-3">
        <Notice tone="amber" title="Copie o link agora">
          Só aparece desta vez. Envie-o a {created.invite.name} ({created.invite.email}) para ativar a conta.
        </Notice>
        <Input readOnly aria-label="Link do convite" value={created.link} onFocus={(e) => e.currentTarget.select()} />
        <Button block icon={<Copy className="size-4" />} onClick={onCopy}>
          Copiar link
        </Button>
        <Button block variant="secondary" onClick={onClose}>
          Já copiei, adicionar outro
        </Button>
      </CardBody>
    </Card>
  )
}
