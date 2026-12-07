import { FilterSelect, ListToolbar, NoResults, SearchBox } from '@/components/common/listTools'
import type { AccountReview, ChangeRequest, Organization } from '@/shared/api/types'
import { categoryNames, dateTime, DOC_KIND, DOC_STATUS, formatIban, ORG_TYPE } from '@/shared/lib/format'
import { Badge, Button, Card, Empty, Input, KeyValues, Loading, Modal, Notice, PageHeader, StatusBadge, Table, Tabs, Td, Th } from '@/shared/ui/kit'
import { CircleCheck } from 'lucide-react'
import { Link } from 'react-router'
import { useAccountModal, useAccounts, useChangeModal, useIbanModal } from './container'
import './style.css'

export default function Accounts() {
  const {
    tab,
    setTab,
    accounts,
    ibans,
    changes,
    search,
    type,
    setType,
    openA,
    setOpenA,
    openI,
    setOpenI,
    openC,
    setOpenC,
    newOnes,
    ibanOnes,
    changeOnes,
    types,
    clear,
    cur,
    kindOf,
  } = useAccounts()
  return (
    <>
      <PageHeader title="Validar contas" subtitle="Contas novas, alterações de IBAN e motoristas que mudaram de situação." />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'new', label: 'Contas novas', count: accounts.data?.length },
          { id: 'iban', label: 'Alterações de IBAN', count: ibans.data?.length },
          { id: 'change', label: 'Pedidos de motoristas', count: changes.data?.filter((x) => x.status === 'PENDING').length },
        ]}
      />
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Nome, NIF ou e-mail" />
        {tab !== 'change' && (
          <FilterSelect
            label="Tipo de conta"
            all="Todos os tipos"
            value={type}
            onChange={setType}
            options={types.map((t) => ({ value: t, label: ORG_TYPE[t] }))}
          />
        )}
      </ListToolbar>
      <Card>
        {cur.q.isLoading ? (
          <Loading />
        ) : !cur.q.data?.length ? (
          <Empty title={cur.empty} icon={<CircleCheck className="size-5" />} />
        ) : !cur.list.length ? (
          <NoResults card={false} onClear={clear} />
        ) : tab === 'new' ? (
          <Table className="[&_table]:min-w-[760px]">
            <thead>
              <tr>
                <Th>Conta</Th>
                <Th>Responsável</Th>
                <Th>Documentos</Th>
                <Th>IBAN</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {newOnes.map((a) => {
                const ok = a.documents.filter((d) => d.status === 'APPROVED').length
                return (
                  <tr key={a.org.id} className="cursor-pointer hover:bg-surface" onClick={() => setOpenA(a)}>
                    <Td className="font-semibold">
                      {a.org.name}
                      <span className="block text-[12px] font-normal text-muted">
                        {kindOf(a.org)} · NIF {a.org.nif} · {dateTime(a.org.createdAt)}
                      </span>
                    </Td>
                    <Td className="text-[13px]">
                      {a.responsible?.name ?? '—'}
                      <span className="block text-[12px] text-muted">{a.org.email}</span>
                    </Td>
                    <Td className="text-[13px]">
                      {a.documents.length ? (
                        <Badge tone={ok === a.documents.length ? 'green' : 'amber'}>
                          {ok} de {a.documents.length} aprovados
                        </Badge>
                      ) : (
                        <span className="text-muted">Sem documentos</span>
                      )}
                      {a.vehicles.length > 0 && (
                        <span className="mt-1 block text-[12px] text-muted">{a.vehicles.length === 1 ? '1 viatura' : `${a.vehicles.length} viaturas`}</span>
                      )}
                    </Td>
                    <Td className="tabular text-[12px]">{a.org.ibanRequest ? formatIban(a.org.ibanRequest.iban) : <span className="text-muted">—</span>}</Td>
                    <Td className="text-right">
                      <Button size="sm" onClick={() => setOpenA(a)}>
                        Analisar
                      </Button>
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        ) : tab === 'iban' ? (
          <Table className="[&_table]:min-w-[760px]">
            <thead>
              <tr>
                <Th>Conta</Th>
                <Th>IBAN atual</Th>
                <Th>IBAN novo</Th>
                <Th>Pedido</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {ibanOnes.map((o) => (
                <tr key={o.id} className="cursor-pointer hover:bg-surface" onClick={() => setOpenI(o)}>
                  <Td className="font-semibold">
                    {o.name}
                    <span className="block text-[12px] font-normal text-muted">
                      {ORG_TYPE[o.type]} · NIF {o.nif}
                    </span>
                  </Td>
                  <Td className="tabular text-[12px]">{formatIban(o.iban)}</Td>
                  <Td className="tabular text-[12px] font-semibold">{formatIban(o.ibanRequest!.iban)}</Td>
                  <Td className="text-[13px]">{dateTime(o.ibanRequest!.requestedAt)}</Td>
                  <Td className="text-right">
                    <Button size="sm" onClick={() => setOpenI(o)}>
                      Analisar
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <Table className="[&_table]:min-w-[700px]">
            <thead>
              <tr>
                <Th>Motorista</Th>
                <Th>Pedido</Th>
                <Th>Estado</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {changeOnes.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-surface" onClick={() => setOpenC(r)}>
                  <Td className="font-semibold">
                    {r.userName}
                    <span className="block text-[12px] font-normal text-muted">
                      Hoje em {r.orgName} · {dateTime(r.createdAt)}
                    </span>
                  </Td>
                  <Td className="text-[13px]">
                    Quer passar a {r.target === 'FLEET' ? 'frota' : 'motorista independente'}
                    {r.note && (
                      <span className="block max-w-[260px] truncate text-[12px] text-muted" title={r.note}>
                        {r.note}
                      </span>
                    )}
                  </Td>
                  <Td>
                    <Badge tone={r.status === 'PENDING' ? 'amber' : 'green'}>{r.status === 'PENDING' ? 'Por tratar' : 'Tratado'}</Badge>
                  </Td>
                  <Td className="text-right">
                    <Button size="sm" variant={r.status === 'PENDING' ? 'primary' : 'secondary'} onClick={() => setOpenC(r)}>
                      {r.status === 'PENDING' ? 'Analisar' : 'Ver'}
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {openA && <AccountModal key={openA.org.id} a={openA} onClose={() => setOpenA(null)} />}
      {openI && <IbanModal key={openI.id} o={openI} onClose={() => setOpenI(null)} />}
      {openC && <ChangeModal key={openC.id} r={openC} onClose={() => setOpenC(null)} />}
    </>
  )
}

function AccountModal({ a, onClose }: { a: AccountReview; onClose: () => void }) {
  const { note, setNote, decide, o } = useAccountModal({ a, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      title={o.name}
      subtitle={`${o.directBrand ? 'Marca com campanhas próprias' : ORG_TYPE[o.type]} · criada ${dateTime(o.createdAt)}`}
      footer={
        <>
          <Button variant="danger" loading={decide.isPending && decide.variables === false} onClick={() => decide.mutate(false)}>
            Recusar
          </Button>
          <Button variant="success" loading={decide.isPending && decide.variables === true} onClick={() => decide.mutate(true)}>
            Aprovar conta
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-[13px]">
        <KeyValues
          items={[
            ['NIF', o.nif],
            ['E-mail', o.email],
            ['Morada', o.address || '—'],
            ['Responsável', a.responsible ? `${a.responsible.name} · ${a.responsible.phone}` : '—'],
          ]}
        />
        {o.ibanRequest && (
          <p>
            IBAN <span className="tabular font-semibold">{formatIban(o.ibanRequest.iban)}</span> · comprovativo: {o.ibanRequest.proofName}
          </p>
        )}
        <ul className="space-y-1 border-t border-line pt-3">
          {a.documents.map((d) => (
            <li key={d.id}>
              <Link
                to={`/admin/documents?doc=${d.id}`}
                className="-mx-2 flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-surface"
                title="Abrir em Documentos"
              >
                <span className="min-w-0 truncate">
                  <span className="font-semibold text-electric">{DOC_KIND[d.kind]}</span> <span className="text-muted">· {d.fileName}</span>
                </span>
                <StatusBadge map={DOC_STATUS} value={d.status} />
              </Link>
            </li>
          ))}
          {!a.documents.length && <li className="text-muted">Ainda sem documentos enviados.</li>}
          {a.vehicles.map((v) => (
            <li key={v.id} className="text-muted">
              Viatura {v.plate}: {v.brand} {v.model} {v.year} · faz {categoryNames(v.categories)}
            </li>
          ))}
        </ul>
        <Input placeholder="Nota (obrigatória para recusar)" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Modal>
  )
}

function IbanModal({ o, onClose }: { o: Organization; onClose: () => void }) {
  const { note, setNote, decide } = useIbanModal({ o, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      title={`IBAN novo · ${o.name}`}
      subtitle={`${ORG_TYPE[o.type]} · pedido ${dateTime(o.ibanRequest!.requestedAt)}`}
      footer={
        <>
          <Button variant="danger" loading={decide.isPending && decide.variables === false} onClick={() => decide.mutate(false)}>
            Recusar
          </Button>
          <Button variant="success" loading={decide.isPending && decide.variables === true} onClick={() => decide.mutate(true)}>
            Aprovar IBAN
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-[13px]">
        <KeyValues
          items={[
            ['IBAN atual', formatIban(o.iban)],
            ['IBAN novo', formatIban(o.ibanRequest!.iban)],
            ['Comprovativo bancário', o.ibanRequest!.proofName],
          ]}
        />
        <Notice tone="neutral">Confira se o IBAN escrito bate com o comprovativo: se estiver errado, o dinheiro vai para outra pessoa.</Notice>
        <Input placeholder="Nota (obrigatória para recusar)" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Modal>
  )
}

function ChangeModal({ r, onClose }: { r: ChangeRequest; onClose: () => void }) {
  const { note, setNote, resolve, pending } = useChangeModal({ r, onClose })
  return (
    <Modal
      open
      onClose={onClose}
      title={r.userName}
      subtitle={`Hoje em ${r.orgName} · ${dateTime(r.createdAt)}`}
      footer={
        pending ? (
          <Button loading={resolve.isPending} onClick={() => resolve.mutate(undefined)}>
            Marcar como tratado
          </Button>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Fechar
          </Button>
        )
      }
    >
      <div className="space-y-3 text-[13px]">
        <p className="text-sm font-semibold">Quer passar a {r.target === 'FLEET' ? 'frota' : 'motorista independente'}</p>
        {r.note && <p className="rounded-[10px] bg-surface p-3 text-sm">{r.note}</p>}
        {pending ? (
          <Input placeholder="Resposta ao motorista (opcional)" value={note} onChange={(e) => setNote(e.target.value)} />
        ) : (
          <p className="text-muted">{r.resolution}</p>
        )}
      </div>
    </Modal>
  )
}
