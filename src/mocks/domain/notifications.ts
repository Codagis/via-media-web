import type { Notification, NotificationInbox } from '@/shared/api/types'

/** A caixa de notificações (T-01.02), na demonstração: o mesmo contrato e as mesmas regras da API. */

export const MAX_SIZE = 100

/** Os erros de `page` e `size`, com as mensagens da API (vazio quando estão certos). */
export function pageProblems(page: number, size: number): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!Number.isInteger(page) || page < 0) errors.page = 'A página não pode ser negativa.'
  if (!Number.isInteger(size) || size < 1) errors.size = 'Peça pelo menos uma notificação por página.'
  if (size > MAX_SIZE) errors.size = 'Peça no máximo 100 notificações por página.'
  return errors
}

/** Mais recentes primeiro (desempate pelo id); o `unread` conta todas as não lidas, qualquer que seja o filtro. */
export function inboxOf(all: Notification[], unreadOnly: boolean, page: number, size: number): NotificationInbox {
  const sorted = [...all].sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
  const filtered = sorted.filter((n) => !unreadOnly || !n.read)
  return {
    unread: all.filter((n) => !n.read).length,
    content: filtered.slice(page * size, page * size + size),
    page,
    size,
    totalElements: filtered.length,
    totalPages: Math.ceil(filtered.length / size),
  }
}
