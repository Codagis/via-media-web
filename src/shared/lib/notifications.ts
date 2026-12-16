import type { NotificationInbox, NotificationQuery } from '@/shared/api/types'

/** Central de notificações (T-01.02): o filtro no endereço e a marcação como lida antes de a API responder. */

/** Quantas notificações o sino mostra; as restantes ficam na página /notificacoes. */
export const BELL_SIZE = 8
export const PAGE_SIZE = 20

/** O sino e a página voltam a pedir a caixa a cada 30 s: uma notificação nova sobe o contador (critério 1). */
export const REFRESH_MS = 30_000

/** `?estado=nao-lidas` mostra só as não lidas; `?pagina=2` é a segunda página (no endereço começa em 1). */
export const STATE_PARAM = 'estado'
export const UNREAD = 'nao-lidas'
export const PAGE_PARAM = 'pagina'

/** O pedido à API a partir do endereço. Valores estranhos voltam ao início (todas, primeira página). */
export function queryFromParams(params: URLSearchParams): Required<NotificationQuery> {
  const page = Number(params.get(PAGE_PARAM))
  return { unreadOnly: params.get(STATE_PARAM) === UNREAD, page: Number.isInteger(page) && page > 1 ? page - 1 : 0, size: PAGE_SIZE }
}

/** Critério 2: a notificação clicada fica lida e o contador desce um. Uma já lida (ou de outra página) não muda nada. */
export function withRead(inbox: NotificationInbox, id: string): NotificationInbox {
  if (!inbox.content.some((n) => n.id === id && !n.read)) return inbox
  return { ...inbox, unread: Math.max(0, inbox.unread - 1), content: inbox.content.map((n) => (n.id === id ? { ...n, read: true } : n)) }
}

/** «Marcar todas como lidas»: o contador fica a zero. */
export const withAllRead = (inbox: NotificationInbox): NotificationInbox => ({ ...inbox, unread: 0, content: inbox.content.map((n) => ({ ...n, read: true })) })

/** O número do sino: acima de 99 mostra «99+». */
export const unreadLabel = (unread: number) => (unread > 99 ? '99+' : String(unread))
