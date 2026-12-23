import { FilterSelect, ListToolbar, NoResults, Pagination, SearchBox } from '@/components/common/listTools'
import type { AccountApproval, ClientInput } from '@/shared/api/types'
import { DistrictMunicipalityFields, NifField, PhoneField, PostalCodeField } from '@/shared/ui/inputs'
import { Badge, BrandLogo, Button, Card, cn, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Table, Td, Th } from '@/shared/ui/kit'
import { Pencil, Plus, Store } from 'lucide-react'
import { Controller } from 'react-hook-form'
import { APPROVAL, useClientModal, useClientsPage } from './container'
import './style.css'

export default function ClientsPage() {
  const { list, rows, filtered, q, setQ, approval, setApproval, setPage, clear, edit, setEdit, open } = useClientsPage()
  const page = list.data
  return (
    <>
      <PageHeader
        title="Clientes"
        subtitle="As marcas para quem lança campanhas. Pode criar campanhas para uma marca logo depois de a registar, enquanto a Via Media valida a conta."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => open()}>
            Novo cliente
          </Button>
        }
      />
      <ListToolbar>
        <SearchBox value={q} onChange={setQ} placeholder="Marca, NIF ou e-mail" />
        <FilterSelect
          label="Estado da conta"
          all="Todos os estados"
          value={approval}
          onChange={setApproval}
          options={(Object.keys(APPROVAL) as AccountApproval[]).map((a) => ({ value: a, label: APPROVAL[a][0] }))}
        />
      </ListToolbar>
      <Card>
        {list.isError ? (
          <div className="space-y-3 p-5">
            <ErrorBox error={list.error} />
            <Button size="sm" variant="secondary" onClick={() => void list.refetch()}>
              Tentar de novo
            </Button>
          </div>
        ) : !page ? (
          <Loading />
        ) : rows.length ? (
          <div className={cn(list.isPlaceholderData && 'opacity-60')}>
            <Table>
              <thead>
                <tr>
                  <Th>Marca</Th>
                  <Th>Estado</Th>
                  <Th>NIF</Th>
                  <Th>Contacto</Th>
                  <Th className="text-right">Campanhas</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <Td>
                      <span className="flex items-center gap-3 font-semibold">
                        <BrandLogo name={c.name} /> {c.name}
                      </span>
                    </Td>
                    <Td>
                      <Badge tone={APPROVAL[c.approval][1]}>{APPROVAL[c.approval][0]}</Badge>
                      {c.approvalNote && <span className="mt-1 block text-[12px] text-muted">{c.approvalNote}</span>}
                    </Td>
                    <Td className="tabular">{c.nif}</Td>
                    <Td className="text-[13px]">
                      {c.managerName || '—'}
                      <span className="block text-muted">{c.email}</span>
                    </Td>
                    <Td className="tabular text-right">{c.campaigns}</Td>
                    <Td className="text-right">
                      <Button size="sm" variant="ghost" aria-label={`Editar ${c.name}`} icon={<Pencil className="size-3.5" />} onClick={() => open(c)}>
                        Editar
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={page.page} size={page.size} total={page.totalElements} onChange={setPage} />
          </div>
        ) : filtered ? (
          <NoResults card={false} onClear={clear} />
        ) : (
          <Empty
            title="Ainda sem clientes"
            icon={<Store className="size-5" />}
            action={
              <Button size="sm" onClick={() => open()}>
                Registar a primeira marca
              </Button>
            }
          >
            Registe uma marca para poder criar campanhas para ela.
          </Empty>
        )}
      </Card>
      {edit && <ClientModal key={edit.id ?? 'new'} id={edit.id} initial={edit.form} onClose={() => setEdit(null)} />}
    </>
  )
}

function ClientModal({ id, initial, onClose }: { id: string | null; initial: ClientInput; onClose: () => void }) {
  const { form, errors, save, submit } = useClientModal({ id, initial, onClose })
  const { control, register, setValue, watch } = form
  return (
    <Modal
      open
      onClose={onClose}
      title={id ? `Editar ${initial.name}` : 'Novo cliente'}
      subtitle={id ? 'O NIF e o e-mail não se alteram.' : 'Obrigatórios: nome, NIF e e-mail. O resto pode completar depois.'}
      wide
      footer={
        <Button type="submit" form="client-form" loading={save.isPending}>
          Guardar
        </Button>
      }
    >
      <form id="client-form" noValidate onSubmit={(e) => void submit(e)} className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome da marca" error={errors.name?.message} className="sm:col-span-2" required>
          <Input {...register('name')} aria-invalid={!!errors.name} placeholder="Ex.: Fresco Market, S.A." />
        </Field>
        <Controller
          control={control}
          name="nif"
          render={({ field }) => (
            <NifField label="NIF" value={field.value} onChange={field.onChange} error={errors.nif?.message} disabled={!!id} required={!id} />
          )}
        />
        <Field
          label="E-mail"
          hint={id ? 'É o acesso do utilizador da marca.' : 'A marca recebe aqui o convite e entra com este e-mail.'}
          error={errors.email?.message}
          required={!id}
        >
          <Input type="email" {...register('email')} aria-invalid={!!errors.email} readOnly={!!id} className={cn(id && 'bg-surface')} />
        </Field>
        <Field
          label="Morada"
          hint="Se a indicar, preencha também o código postal, o distrito e o concelho."
          error={errors.address?.message}
          className="sm:col-span-2"
        >
          <Input {...register('address')} aria-invalid={!!errors.address} />
        </Field>
        <Controller
          control={control}
          name="postalCode"
          render={({ field }) => <PostalCodeField label="Código postal" value={field.value} onChange={field.onChange} error={errors.postalCode?.message} />}
        />
        <DistrictMunicipalityFields
          district={watch('district')}
          municipality={watch('municipality')}
          onChange={(district, municipality) => {
            setValue('district', district)
            setValue('municipality', municipality)
          }}
          errors={{ district: errors.district?.message ?? '', municipality: errors.municipality?.message ?? '' }}
        />
        <Field label="Nome do contacto" error={errors.managerName?.message}>
          <Input {...register('managerName')} aria-invalid={!!errors.managerName} />
        </Field>
        <Controller
          control={control}
          name="managerPhone"
          render={({ field }) => <PhoneField label="Telefone" value={field.value} onChange={field.onChange} error={errors.managerPhone?.message} />}
        />
      </form>
    </Modal>
  )
}
