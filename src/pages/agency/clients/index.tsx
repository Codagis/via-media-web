import { FilterSelect, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { ApiError } from '@/shared/api/client'
import type { AccountApproval, ClientInput } from '@/shared/api/types'
import { DISTRICTS, MUNICIPALITIES } from '@/shared/lib/format'
import { logoFromFile } from '@/shared/lib/image'
import { toast } from '@/shared/ui/feedback'
import { ComboBox, IbanField, NifField, PhoneField, PostalCodeField } from '@/shared/ui/inputs'
import { Badge, BrandLogo, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Table, Td, Th } from '@/shared/ui/kit'
import { Pencil, Plus, Store } from 'lucide-react'
import { APPROVAL, useClientModal, useClientsPage } from './container'
import './style.css'

export default function ClientsPage() {
  const { data, isLoading, edit, setEdit, search, approval, setApproval, found, list, open } = useClientsPage()
  return (
    <>
      <PageHeader
        title="Clientes"
        subtitle="As marcas para quem lança campanhas. Cada uma recebe um acesso para acompanhar as suas campanhas e o pagamento combinado."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => open()}>
            Novo cliente
          </Button>
        }
      />
      {data.length > 0 && (
        <ListToolbar>
          <SearchBox value={search.q} onChange={search.setQ} placeholder="Marca, NIF, responsável ou e-mail" />
          <FilterSelect
            label="Estado da conta"
            all="Todos os estados"
            value={approval}
            onChange={setApproval}
            options={(Object.keys(APPROVAL) as AccountApproval[]).map((a) => ({
              value: a,
              label: APPROVAL[a],
              count: found.filter((c) => c.approval === a).length,
            }))}
          />
        </ListToolbar>
      )}
      {data.length > 0 && !list.length ? (
        <NoResults
          onClear={() => {
            search.setQ('')
            setApproval('')
          }}
        />
      ) : (
        <Card>
          {isLoading ? (
            <Loading />
          ) : data.length ? (
            <Table>
              <thead>
                <tr>
                  <Th>Marca</Th>
                  <Th>NIF</Th>
                  <Th>Contacto</Th>
                  <Th className="text-right">Campanhas</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <Td>
                      <span className="flex items-center gap-3 font-semibold">
                        <BrandLogo src={c.logoUrl} name={c.name} /> {c.name}
                        {c.approval === 'PENDING' && <Badge tone="amber">A aguardar a Via Media</Badge>}
                      </span>
                    </Td>
                    <Td className="tabular">{c.nif || '—'}</Td>
                    <Td className="text-[13px]">
                      {c.managerName || '—'}
                      <span className="block text-muted">{c.email}</span>
                    </Td>
                    <Td className="tabular text-right">{c.campaigns}</Td>
                    <Td className="text-right">
                      <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => open(c)}>
                        Editar
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <Empty title="Ainda sem clientes" icon={<Store className="size-5" />}>
              Cadastre a primeira marca para poder criar campanhas para ela.
            </Empty>
          )}
        </Card>
      )}
      {edit && <ClientModal key={edit.id ?? 'new'} id={edit.id} initial={edit.form} onClose={() => setEdit(null)} />}
    </>
  )
}

function ClientModal({ id, initial, onClose }: { id: string | null; initial: ClientInput; onClose: () => void }) {
  const { f, setF, errors, setErrors, save, put, bind } = useClientModal({ id, initial, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      title={id ? `Editar ${initial.name}` : 'Novo cliente'}
      subtitle="Obrigatórios: nome, NIF e e-mail. O resto pode completar depois."
      wide
      footer={
        <Button loading={save.isPending} onClick={() => save.mutate(undefined, { onError: (e) => e instanceof ApiError && setErrors(e.fieldErrors) })}>
          Guardar
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome da marca" error={errors.name} className="sm:col-span-2" required>
          <Input {...bind('name')} placeholder="Ex.: Fresco Market, S.A." />
        </Field>
        <NifField label="NIF" value={f.nif} onChange={put('nif')} error={errors.nif} required />
        <Field label="E-mail" hint="É com este e-mail que a marca entra na plataforma." error={errors.email} required>
          <Input type="email" {...bind('email')} />
        </Field>
        <Field label="Morada" error={errors.address} className="sm:col-span-2">
          <Input {...bind('address')} />
        </Field>
        <PostalCodeField label="Código postal" value={f.postalCode} onChange={put('postalCode')} error={errors.postalCode} />
        <Field label="Distrito" error={errors.district}>
          <ComboBox
            value={f.district}
            onChange={(district) => setF((x) => ({ ...x, district, municipality: '' }))}
            options={DISTRICTS}
            placeholder="Escreva ou escolha"
          />
        </Field>
        <Field label="Concelho" error={errors.municipality}>
          <ComboBox
            value={f.municipality}
            onChange={put('municipality')}
            options={MUNICIPALITIES[f.district] ?? []}
            disabled={!f.district}
            placeholder={f.district ? 'Escreva ou escolha' : 'Escolha primeiro o distrito'}
          />
        </Field>
        <IbanField label="IBAN" value={f.iban} onChange={put('iban')} error={errors.iban} />
        <Field label="Nome do contacto" error={errors.managerName}>
          <Input {...bind('managerName')} />
        </Field>
        <PhoneField label="Telefone" value={f.managerPhone} onChange={put('managerPhone')} error={errors.managerPhone} />
        <div className="sm:col-span-2">
          <p className="mb-1.5 text-[13px] font-semibold text-graphite">Logo da marca</p>
          <div className="flex items-center gap-3">
            <BrandLogo src={f.logoUrl} name={f.name || 'Logo'} className="size-14" />
            <Input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                try {
                  const logoUrl = await logoFromFile(file)
                  setF((x) => ({ ...x, logoUrl }))
                } catch (err) {
                  toast.fromError(err)
                }
              }}
            />
          </div>
          <p className="mt-1.5 text-[12px] text-muted">Carregando o logo da marca, ele aparece nas campanhas publicadas para ela.</p>
        </div>
      </div>
    </Modal>
  )
}
