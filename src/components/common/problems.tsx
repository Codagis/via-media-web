import { FilterSelect, ListToolbar, NoResults, SearchBox, useSearch } from '@/components/common/listTools'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { IssueSide, IssueStatus, PaymentIssueRow } from '@/shared/api/types'
import { dateTime, money, PAYMENT_ISSUE, type Tone } from '@/shared/lib/format'
import { Badge, Card, cn, Empty, ErrorBox, Loading } from '@/shared/ui/kit'
import { useQuery } from '@tanstack/react-query'
import { CircleCheck, MessageSquareWarning } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

export const ISSUE_STATUS: Record<IssueStatus, [string, Tone]> = {
  OPEN: ['À espera de resposta', 'amber'],
  ANSWERED: ['Em conversa', 'blue'],
  ESCALATED: ['Com a Via Media', 'navy'],
  RESOLVED: ['Resolvido', 'green'],
}

export const SIDE: Record<IssueSide, string> = { REPORTER: 'Recebe', PAYER: 'Paga', PLATFORM: 'Via Media' }

export const problemLink = (base: string, kind: string, id: string) => `${base}/problems/${kind}/${id}`

export const otherOf = (r: PaymentIssueRow) => (r.me === 'REPORTER' ? r.payerName : r.me === 'PAYER' ? r.receiverName : `${r.receiverName} ← ${r.payerName}`)

export function ProblemList({ base, escalatedOnly = false }: { base: string; escalatedOnly?: boolean }) {
  const navigate = useNavigate()
  const { data, isLoading, error } = useQuery({ queryKey: qk.issues, queryFn: () => endpoints.paymentIssues() })
  // Um só filtro de estado (sem abas): os por resolver aparecem primeiro e os resolvidos descem.
  const [status, setStatus] = useState<IssueStatus | 'UNRESOLVED' | ''>('')
  const search = useSearch()
  if (isLoading) return <Loading />
  if (error) return <ErrorBox error={error} />
  const all = (data?.content ?? []).filter((r) => !escalatedOnly || r.me === 'PLATFORM' || r.platformIsParty)
  const found = all.filter((r) =>
    search.match(r.campaignTitle, r.title, r.receiverName, r.payerName, r.issue.note, ...(r.issue.messages ?? []).map((m) => m.text)),
  )
  const matches = (r: PaymentIssueRow, s: typeof status) => !s || (s === 'UNRESOLVED' ? r.status !== 'RESOLVED' : r.status === s)
  const list = found.filter((r) => matches(r, status)).sort((a, b) => Number(a.status === 'RESOLVED') - Number(b.status === 'RESOLVED'))
  return (
    <>
      <ListToolbar>
        <SearchBox value={search.q} onChange={search.setQ} placeholder="Campanha, empresa ou mensagem" />
        <FilterSelect
          label="Estado"
          all="Todos os estados"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'UNRESOLVED' as const, label: 'Por resolver', count: found.filter((r) => matches(r, 'UNRESOLVED')).length },
            ...(['OPEN', 'ANSWERED', 'ESCALATED', 'RESOLVED'] as IssueStatus[]).map((s) => ({
              value: s,
              label: ISSUE_STATUS[s][0],
              count: found.filter((r) => r.status === s).length,
            })),
          ]}
        />
      </ListToolbar>
      <Card>
        {!all.length ? (
          <Empty title="Sem problemas" icon={<CircleCheck className="size-5" />}>
            Quando um pagamento correr mal, use "Tive um problema" no pagamento recebido: a conversa aparece aqui.
          </Empty>
        ) : !list.length ? (
          <NoResults
            card={false}
            onClear={() => {
              search.setQ('')
              setStatus('')
            }}
          />
        ) : (
          <ul className="divide-y divide-line">
            {list.map((r) => {
              const last = r.issue.messages?.[r.issue.messages.length - 1]
              return (
                <li key={r.kind + r.id}>
                  <button
                    type="button"
                    className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface sm:px-5"
                    onClick={() => navigate(problemLink(base, r.kind, r.id))}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{r.campaignTitle}</span>
                      <span className="block text-[12px] text-muted">
                        {r.title} · {money(r.amount)} · {SIDE[r.me]} · com {otherOf(r)}
                      </span>
                      <span className="mt-1 block truncate text-[13px] text-graphite">
                        <strong>{PAYMENT_ISSUE[r.issue.reason]}</strong>
                        {last ? ` — ${last.byName}: ${last.text || `anexo ${last.attachmentName ?? ''}`}` : r.issue.note ? ` — ${r.issue.note}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <Badge tone={ISSUE_STATUS[r.status][1]}>{ISSUE_STATUS[r.status][0]}</Badge>
                      <span className="mt-1 block text-[11px] text-muted">{dateTime(r.lastAt)}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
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
