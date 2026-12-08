import { NewAccountModal } from '@/components/admin/invites'
import { KIND, kindOf, receives } from '@/components/admin/users'
import { FilterSelect, ListToolbar, NoResults, paginate, Pagination, SearchBox } from '@/components/common/listTools'
import { ACCOUNT_APPROVAL, dateTime, formatIban } from '@/shared/lib/format'
import { toast } from '@/shared/ui/feedback'
import { Badge, Button, Card, Empty, Loading, PageHeader, StatusBadge, Table, Tabs, Td, Th } from '@/shared/ui/kit'
import { Link2, Pencil, UserPlus, Users } from 'lucide-react'
import { INVITE_KIND, KINDS, restricted, TAB_LABEL, TABS, useUsersPage, type Row, type Tab } from './container'
import './style.css'

export default function UsersPage() {
  const { isAdmin, navigate, users, orgs, loading, invites, kind, setKind, tab, setTab, search, creating, setCreating, cancel, page, setPage } = useUsersPage()
  // Só a administração vê e gere as contas por ativar.
  if (loading) return <Loading />
  // A equipa da Via Media fica só em Equipa: aqui estão as contas de clientes e parceiros.
  const rows: Row[] = [
    ...orgs.map((o) => ({ key: o.id, name: o.name, kind: kindOf(o), people: users.filter((u) => u.orgId === o.id), org: o })),
    ...(invites.data ?? [])
      .filter((i) => i.status === 'PENDING')
      .map((i) => ({ key: i.id, name: i.kind === 'TEAM' ? i.name : i.companyName, kind: INVITE_KIND[i.kind], people: [], invite: i })),
  ].filter((r) => r.kind !== 'TEAM')
  const matches = (r: Row) =>
    search.match(r.name, r.org?.nif, r.org?.email, r.org?.iban, r.invite?.name, r.invite?.email, ...r.people.flatMap((u) => [u.name, u.email]))
  const inTab = (r: Row, t: Tab) => t === 'ALL' || (t === 'INVITED' ? !!r.invite : t === 'RESTRICTED' ? restricted(r.people) : r.org?.approval === t)
  const byKind = rows.filter((r) => (!kind || r.kind === kind) && matches(r))
  const shown = byKind.filter((r) => inTab(r, tab)).sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.name.localeCompare(b.name))
  const paged = paginate(shown, page)
  return (
    <>
      <PageHeader
        title="Utilizadores"
        subtitle="Todas as contas: abra uma para ver os dados, o IBAN, o plano, as pessoas e o estado."
        actions={
          isAdmin && (
            <Button icon={<UserPlus className="size-4" />} onClick={() => setCreating(true)}>
              Nova conta
            </Button>
          )
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={TABS.filter((t) => t !== 'INVITED' || isAdmin).map((t) => ({ id: t, label: TAB_LABEL[t], count: byKind.filter((r) => inTab(r, t)).length }))}
      />
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Conta, NIF, IBAN, pessoa ou e-mail" />
        <FilterSelect
          label="Tipo de conta"
          all="Todos os tipos"
          value={kind}
          onChange={setKind}
          options={KINDS.filter((k) => k !== 'TEAM').map((k) => ({ value: k, label: KIND[k], count: rows.filter((r) => r.kind === k && matches(r)).length }))}
        />
      </ListToolbar>
      <Card>
        {shown.length ? (
          <>
            <Table className="[&_table]:min-w-[760px]">
              <thead>
                <tr>
                  <Th>Conta</Th>
                  <Th>Pessoas</Th>
                  <Th>IBAN</Th>
                  <Th>Estado</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {paged.items.map((r) => {
                  const o = r.org
                  return (
                    <tr
                      key={r.key}
                      className={o ? 'cursor-pointer hover:bg-surface' : undefined}
                      onClick={o ? () => navigate(`/admin/users/${o.id}`) : undefined}
                    >
                      <Td className="font-semibold">
                        {r.name}
                        <span className="block text-[12px] font-normal text-muted">
                          <span className={r.kind === 'TEAM' ? 'font-semibold text-royal' : undefined}>{KIND[r.kind]}</span>
                          {o?.nif ? ` · NIF ${o.nif}` : ''}
                        </span>
                      </Td>
                      <Td className="text-[13px]">
                        {r.invite ? (
                          <>
                            {r.invite.name}
                            <span className="block text-[12px] text-muted">{r.invite.email}</span>
                          </>
                        ) : r.people.length ? (
                          <>
                            {r.people
                              .slice(0, 2)
                              .map((u) => u.name)
                              .join(', ')}
                            {r.people.length > 2 && <span className="text-muted"> e mais {r.people.length - 2}</span>}
                          </>
                        ) : (
                          <span className="text-muted">Ninguém</span>
                        )}
                      </Td>
                      <Td className="tabular text-[12px]">
                        {!o ? (
                          <span className="text-muted">—</span>
                        ) : o.iban ? (
                          formatIban(o.iban)
                        ) : receives(o) ? (
                          <Badge tone="red">Em falta</Badge>
                        ) : (
                          <span className="text-muted">Não recebe</span>
                        )}
                        {o?.ibanRequest?.status === 'PENDING' && <span className="mt-1 block font-semibold text-amber-700">IBAN novo por conferir</span>}
                      </Td>
                      <Td>
                        {o ? <StatusBadge map={ACCOUNT_APPROVAL} value={o.approval} /> : <Badge tone="blue">Por ativar</Badge>}
                        {restricted(r.people) && (
                          <span className="mt-1 block">
                            <Badge tone="amber">Com alerta ou bloqueio</Badge>
                          </span>
                        )}
                        {r.invite && <span className="mt-1 block max-w-[200px] text-[11px] text-muted">Link válido até {dateTime(r.invite.expiresAt)}</span>}
                      </Td>
                      <Td className="text-right">
                        {o && (
                          <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => navigate(`/admin/users/${o.id}`)}>
                            {isAdmin ? 'Editar' : 'Abrir'}
                          </Button>
                        )}
                        {isAdmin && r.invite && (
                          <div className="flex justify-end gap-1 whitespace-nowrap">
                            <button
                              type="button"
                              title="Copiar o link de ativação"
                              aria-label={`Copiar o link de ativação de ${r.name}`}
                              className="grid size-8 place-items-center rounded-lg text-electric hover:bg-electric-50"
                              onClick={() => {
                                void navigator.clipboard?.writeText(r.invite!.link)
                                toast.success('Link copiado')
                              }}
                            >
                              <Link2 className="size-4" />
                            </button>
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={cancel.isPending && cancel.variables === r.invite.id}
                              onClick={() => cancel.mutate(r.invite!.id)}
                            >
                              Cancelar
                            </Button>
                          </div>
                        )}
                      </Td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
            <Pagination page={paged.page} size={paged.size} total={paged.total} onChange={setPage} />
          </>
        ) : rows.length ? (
          <NoResults
            card={false}
            onClear={() => {
              search.setQ('')
              setKind('')
              setTab('ALL')
            }}
          />
        ) : (
          <Empty title="Nenhuma conta" icon={<Users className="size-5" />} />
        )}
      </Card>
      <NewAccountModal open={creating} onClose={() => setCreating(false)} />
    </>
  )
}
