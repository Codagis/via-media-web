import { FilterSelect, ListToolbar, NoResults, Pagination } from '@/components/common/listTools'
import { ISSUE_KIND, ISSUE_STATES, ISSUE_STATUS, otherOf, problemLink, SIDE, type ProblemListState } from '@/components/common/problemList'
import type { IssueKind } from '@/shared/api/types'
import { dateTime, money, PAYMENT_ISSUE } from '@/shared/lib/format'
import { Badge, Button, Card, cn, Empty, ErrorBox, Loading } from '@/shared/ui/kit'
import { CircleCheck, MessageSquareWarning } from 'lucide-react'
import { Link } from 'react-router'

/** A lista de Problemas: a página da API, com o estado e o tipo como filtros. O estado vem de `useProblemList`. */
export function ProblemList({ base, state: s }: { base: string; state: ProblemListState }) {
  const { list } = s
  if (list.isLoading) return <Loading />
  if (list.isError)
    return (
      <Card className="space-y-3 p-5">
        <ErrorBox error={list.error} />
        <Button size="sm" variant="secondary" onClick={() => void list.refetch()}>
          Tentar de novo
        </Button>
      </Card>
    )
  const page = list.data
  const rows = page?.content ?? []
  return (
    <>
      <ListToolbar>
        <FilterSelect label="Estado" all="Todos os estados" value={s.state} onChange={s.setState} options={ISSUE_STATES} />
        <FilterSelect
          label="Tipo de pagamento"
          all="Todos os pagamentos"
          value={s.kind}
          onChange={s.setKind}
          options={(Object.keys(ISSUE_KIND) as IssueKind[]).map((k) => ({ value: k, label: ISSUE_KIND[k] }))}
        />
      </ListToolbar>
      <Card>
        {!rows.length && !s.filtered ? (
          <Empty title="Sem problemas" icon={<CircleCheck className="size-5" />}>
            Quando um pagamento correr mal, use "Tive um problema" no pagamento recebido: a conversa aparece aqui.
          </Empty>
        ) : !rows.length ? (
          <NoResults card={false} onClear={s.clear} />
        ) : (
          <>
            <ul className={cn('divide-y divide-line', list.isPlaceholderData && 'opacity-60')}>
              {rows.map((r) => (
                <li key={r.kind + r.id}>
                  <Link to={problemLink(base, r.kind, r.id)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface sm:px-5">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{r.campaignTitle}</span>
                      <span className="block text-[12px] text-muted">
                        {r.title} · {money(r.amount)} · {SIDE[r.me]} · com {otherOf(r)}
                      </span>
                      <span className="mt-1 block truncate text-[13px] text-graphite">
                        <strong>{PAYMENT_ISSUE[r.reason]}</strong>
                        {r.note ? ` — ${r.note}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <Badge tone={ISSUE_STATUS[r.status][1]}>{ISSUE_STATUS[r.status][0]}</Badge>
                      <span className="mt-1 block text-[11px] text-muted">{dateTime(r.lastAt)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {page && <Pagination page={page.page} size={page.size} total={page.totalElements} onChange={s.setPage} />}
          </>
        )}
      </Card>
    </>
  )
}

export function ProblemLink({ base, kind, id, className }: { base: string; kind: string; id: string; className?: string }) {
  return (
    <Link to={problemLink(base, kind, id)} className={cn('inline-flex items-center gap-1 text-[12px] font-semibold text-electric', className)}>
      <MessageSquareWarning className="size-3.5" />
      Abrir conversa
    </Link>
  )
}
