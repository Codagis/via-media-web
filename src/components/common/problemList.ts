import { endpoints, qk } from '@/shared/api/endpoints'
import type { IssueKind, IssueSide, IssueStatus, PaymentIssueRow } from '@/shared/api/types'
import type { Tone } from '@/shared/lib/format'
import { issueParamsWith, issueQueryFromParams, type IssueState } from '@/shared/lib/paymentIssues'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'

export const ISSUE_STATUS: Record<IssueStatus, [string, Tone]> = {
  OPEN: ['À espera de resposta', 'amber'],
  ANSWERED: ['Em conversa', 'blue'],
  ESCALATED: ['Com a Via Media', 'navy'],
  RESOLVED: ['Resolvido', 'green'],
}

export const ISSUE_KIND: Record<IssueKind, string> = {
  PAYOUT: 'Prestações ao participante',
  RECEIVABLE: 'Entre empresas',
  REPASSE: 'Repasses ao motorista',
}

export const SIDE: Record<IssueSide, string> = { REPORTER: 'Recebe', PAYER: 'Paga', PLATFORM: 'Via Media' }

export const problemLink = (base: string, kind: string, id: string) => `${base}/problems/${kind}/${id}`

export const ISSUE_STATES: { value: IssueState; label: string }[] = [
  { value: 'abertos', label: 'Por resolver' },
  { value: 'resolvidos', label: 'Resolvidos' },
]

export const otherOf = (r: PaymentIssueRow) => (r.me === 'REPORTER' ? r.payerName : r.me === 'PAYER' ? r.receiverName : `${r.receiverName} ← ${r.payerName}`)

/** Estado e ações de ProblemList: a página da API, com o estado, o tipo e a página no endereço. */
export function useProblemList({ enabled = true }: { enabled?: boolean } = {}) {
  const [params, setParams] = useSearchParams()
  const query = issueQueryFromParams(params)
  const list = useQuery({
    queryKey: qk.issueList(query),
    queryFn: () => endpoints.paymentIssues(query),
    placeholderData: keepPreviousData,
    enabled,
  })
  const state: IssueState | '' = query.resolved === false ? 'abertos' : query.resolved === true ? 'resolvidos' : ''
  const kind: IssueKind | '' = query.kind ?? ''
  // Mudar um filtro volta à primeira página. Parte do endereço atual: os outros parâmetros (a aba de Casos) ficam.
  const go = (next: { state?: IssueState | ''; kind?: IssueKind | ''; page?: number }) =>
    setParams(() => issueParamsWith(new URLSearchParams(window.location.search), next), { replace: true })
  return {
    list,
    page: query.page ?? 0,
    state,
    kind,
    filtered: !!state || !!kind,
    setState: (v: IssueState | '') => go({ state: v }),
    setKind: (v: IssueKind | '') => go({ kind: v }),
    setPage: (page: number) => go({ page }),
    clear: () => go({ state: '', kind: '' }),
  }
}

export type ProblemListState = ReturnType<typeof useProblemList>
