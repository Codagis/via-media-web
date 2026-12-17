import { DEFAULT_PAGE_SIZE } from '@/shared/api/client'
import type { IssueKind, PaymentIssueQuery, PaymentIssueRow } from '@/shared/api/types'

/** As mesmas regras da API: mensagem até 2000 caracteres; nota ao pedir ajuda ou resolver até 1900. */
export const MAX_MESSAGE = 2000
export const MAX_NOTE = 1900

/** O filtro de estado no endereço: só os por resolver ou só os resolvidos (a API não filtra os estados intermédios). */
export type IssueState = 'abertos' | 'resolvidos'

export const STATE_PARAM = 'estado'
export const KIND_PARAM = 'tipo'
export const PAGE_PARAM = 'pagina'

export const ISSUE_KINDS: IssueKind[] = ['PAYOUT', 'RECEIVABLE', 'REPASSE']

/** Os filtros e a página da lista, lidos do endereço (a página 1 não aparece no endereço). */
export function issueQueryFromParams(params: URLSearchParams): PaymentIssueQuery {
  const state = params.get(STATE_PARAM)
  const kind = params.get(KIND_PARAM) as IssueKind | null
  const page = Number(params.get(PAGE_PARAM))
  return {
    ...(state === 'abertos' ? { resolved: false } : state === 'resolvidos' ? { resolved: true } : {}),
    ...(kind && ISSUE_KINDS.includes(kind) ? { kind } : {}),
    page: Number.isInteger(page) && page > 1 ? page - 1 : 0,
    size: DEFAULT_PAGE_SIZE,
  }
}

/** O endereço com um filtro ou a página mudados. Mudar um filtro volta à primeira página; os outros parâmetros ficam. */
export function issueParamsWith(current: URLSearchParams, next: { state?: IssueState | ''; kind?: IssueKind | ''; page?: number }) {
  const p = new URLSearchParams(current)
  const set = (key: string, value: string) => (value ? p.set(key, value) : p.delete(key))
  if (next.state !== undefined) set(STATE_PARAM, next.state)
  if (next.kind !== undefined) set(KIND_PARAM, next.kind)
  const page = next.page ?? 0
  set(PAGE_PARAM, page > 0 ? String(page + 1) : '')
  return p
}

/**
 * O pagamento na área de Pagamentos de quem está a ver (a API não envia o link): quem recebe vê-o nos recebidos,
 * quem paga nos pagos. Não há link para a Via Media chamada a ajudar nem para o motorista de frota, que não têm
 * esse pagamento na sua área (a área do motorista só tem Pagamentos para o independente).
 */
export function paymentLinkOf(base: string, r: Pick<PaymentIssueRow, 'me' | 'campaignId'>, independent = false) {
  if (r.me === 'PLATFORM') return null
  if (r.me === 'PAYER') return `${base}/payments/pay/${r.campaignId}?tab=paid`
  if (base === '/driver') return independent ? `/driver/payments/${r.campaignId}?tab=received` : null
  return `${base}/payments/receive/${r.campaignId}?tab=received`
}

/** As ações que a tela oferece na conversa, conforme o lado da pessoa e o estado. A API volta a conferir as permissões. */
export function issueActions(r: Pick<PaymentIssueRow, 'status' | 'reason' | 'kind' | 'me' | 'targetStatus' | 'platformIsParty' | 'escalatedAt'>) {
  const resolved = r.status === 'RESOLVED'
  const rejection = r.reason === 'RECEIPT_REJECTED'
  const receipt = rejection && r.kind === 'PAYOUT'
  return {
    resolved,
    rejection,
    // Recibo recusado: quem recebe envia o documento corrigido, e ele volta a conferência.
    canResend: !resolved && receipt && r.me === 'REPORTER' && r.targetStatus === 'REJECTED',
    resent: !resolved && receipt && r.targetStatus !== 'REJECTED',
    // Quem reportou ou quem pagou dá o problema por resolvido; a Via Media também, quando lhe pediram ajuda.
    // Num recibo recusado, a conversa fecha-se quando quem paga aceita o recibo corrigido (ou o dá por resolvido).
    canResolve: !resolved && ((r.me === 'REPORTER' && !rejection) || r.me === 'PAYER' || (r.me === 'PLATFORM' && !!r.escalatedAt)),
    // Pedir ajuda: uma vez, só as partes, e só se a Via Media não for já uma delas.
    canEscalate: !resolved && !r.platformIsParty && !r.escalatedAt && r.me !== 'PLATFORM',
    // Quem enviou o recibo recusado responde com o recibo corrigido em anexo (regra da tela: a API não o exige).
    needsFile: receipt && r.me === 'REPORTER',
    // A Via Media decide com nota obrigatória.
    noteRequired: r.me === 'PLATFORM',
  }
}

/** O erro de uma mensagem antes de a enviar (texto ou ficheiro, e o texto até 2000 caracteres), ou `null`. */
export function messageProblem(text: string, hasFile: boolean, needsFile = false): Record<string, string> | null {
  if (needsFile && !hasFile) return { fileId: 'Anexe o recibo corrigido para responder à recusa.' }
  if (!text.trim() && !hasFile) return { text: 'Escreva a mensagem ou anexe um ficheiro.' }
  if (text.trim().length > MAX_MESSAGE) return { text: `A mensagem pode ter até ${MAX_MESSAGE} caracteres.` }
  return null
}

/** O erro da nota ao pedir ajuda ou ao resolver (obrigatória quando é a Via Media a decidir), ou `null`. */
export function noteProblem(note: string, required = false) {
  if (required && !note.trim()) return 'Escreva a nota com a decisão da Via Media.'
  if (note.trim().length > MAX_NOTE) return `A nota pode ter até ${MAX_NOTE} caracteres.`
  return null
}

/** O erro da descrição ao abrir um problema (obrigatória no motivo «outro»), ou `null`. */
export function reportProblem(reason: string, note: string) {
  if (reason === 'OTHER' && !note.trim()) return 'Descreva o problema.'
  if (note.trim().length > MAX_MESSAGE) return `A descrição pode ter até ${MAX_MESSAGE} caracteres.`
  return null
}
