import { LockedFeature } from '@/components/agency/plan'
import { FilterSelect, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import { ApiError } from '@/shared/api/client'
import { dateTime } from '@/shared/lib/format'
import { toast } from '@/shared/ui/feedback'
import { NifField, PhoneField } from '@/shared/ui/inputs'
import { Badge, Button, Card, CardBody, CardHeader, Empty, Field, Input, Loading, Notice, PageHeader } from '@/shared/ui/kit'
import { Link2, Search, Wrench } from 'lucide-react'
import { useInstallersPage } from './container'
import './style.css'

export default function InstallersPage() {
  const { has, list, f, errors, setErrors, add, put, existing, search, show, setShow, linked, invites, any, nothing } = useInstallersPage()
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
        <div className="space-y-5">
          {any && (
            <ListToolbar className="mb-0">
              <SearchBox value={search.q} onChange={search.setQ} placeholder="Nome, NIF ou responsável" />
              <FilterSelect
                label="Estado"
                all="Todos os estados"
                value={show}
                onChange={setShow}
                options={[
                  { value: 'ACTIVE', label: 'Ativos', count: linked.length },
                  { value: 'INVITED', label: 'Por ativar', count: invites.length },
                ]}
              />
            </ListToolbar>
          )}
          {nothing && (
            <NoResults
              onClear={() => {
                search.setQ('')
                setShow('')
              }}
            />
          )}
          {!nothing && show !== 'INVITED' && (
            <Card>
              <CardHeader title="Trabalham consigo" icon={<Wrench className="size-4" />} />
              {list.isLoading ? (
                <Loading />
              ) : linked.length ? (
                <ul className="divide-y divide-line">
                  {linked.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[13px]">
                      <span>
                        <span className="block font-semibold text-navy">{o.name}</span>
                        <span className="text-muted">
                          NIF {o.nif} · {o.users.join(', ') || 'Conta por ativar'}
                        </span>
                      </span>
                      {(o.installerFor?.length ?? 0) > 1 && <Badge tone="blue">Trabalha também para outras empresas</Badge>}
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty title={search.active ? 'Nenhum instalador ativo com esta pesquisa' : 'Ainda sem instaladores'}>
                  {search.active ? undefined : 'Cadastre o instalador pelo NIF.'}
                </Empty>
              )}
            </Card>
          )}
          {!nothing && show !== 'ACTIVE' && invites.length > 0 && (
            <Card>
              <CardHeader title="Por ativar" subtitle="O responsável ativa a conta pelo link enviado por e-mail, válido 7 dias." />
              <ul className="divide-y divide-line">
                {invites.map((i) => (
                  <li key={i.id} className="px-5 py-3 text-[13px]">
                    <span className="block font-semibold text-navy">{i.companyName}</span>
                    <span className="text-muted">
                      {i.name} · {i.email}
                    </span>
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
        <Card className="self-start">
          <CardHeader title="Adicionar instalador" icon={<Search className="size-4" />} subtitle="Comece pelo NIF do instalador." />
          <CardBody className="space-y-3">
            <NifField label="NIF do instalador" value={f.nif} onChange={put('nif')} error={errors.nif} required />
            {existing ? (
              <>
                <Notice tone={existing.linked ? 'neutral' : 'blue'} title={existing.name}>
                  {existing.linked ? 'Já trabalha consigo.' : 'Já tem conta na Via Media. Ao associar, passa a ver também as suas campanhas.'}
                </Notice>
                {!existing.linked && (
                  <Button block loading={add.isPending} onClick={() => add.mutate(undefined)}>
                    Associar a {existing.name}
                  </Button>
                )}
              </>
            ) : (
              <>
                <Field label="Nome do instalador ou da empresa" error={errors.companyName} required>
                  <Input value={f.companyName} onChange={(e) => put('companyName')(e.target.value)} />
                </Field>
                <Field label="Responsável" error={errors.name} required>
                  <Input value={f.name} onChange={(e) => put('name')(e.target.value)} />
                </Field>
                <Field label="E-mail do responsável" hint="Recebe o link para ativar a conta." error={errors.email} required>
                  <Input type="email" value={f.email} onChange={(e) => put('email')(e.target.value)} />
                </Field>
                <PhoneField label="Telefone" value={f.phone} onChange={put('phone')} error={errors.phone} required />
                <Button
                  block
                  loading={add.isPending}
                  onClick={() => add.mutate(undefined, { onError: (e) => e instanceof ApiError && setErrors(e.fieldErrors) })}
                >
                  Cadastrar e enviar link
                </Button>
                <p className="text-[12px] text-muted">A conta do instalador não precisa de validação da Via Media.</p>
              </>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  )
}
