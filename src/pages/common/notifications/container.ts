import { useNotificationActions } from '@/components/layout/notifications'
import { endpoints, qk } from '@/shared/api/endpoints'
import { useNow } from '@/shared/lib/clock'
import { PAGE_PARAM, queryFromParams, REFRESH_MS, STATE_PARAM, UNREAD } from '@/shared/lib/notifications'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'

export type Filter = 'all' | 'unread'

export const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'unread', label: 'Por ler' },
]

/** Estado e ações de NotificationsPage: a caixa paginada, com o filtro e a página no endereço. */
export function useNotificationsPage() {
  const [params, setParams] = useSearchParams()
  const query = queryFromParams(params)
  const now = useNow()
  const inbox = useQuery({
    queryKey: qk.notificationInbox(query),
    queryFn: () => endpoints.notifications(query),
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  })
  const { open, readAll } = useNotificationActions()
  const filter: Filter = query.unreadOnly ? 'unread' : 'all'
  // Mudar o filtro volta à primeira página; a página 1 não aparece no endereço.
  const go = (next: { filter?: Filter; page?: number }) =>
    setParams(
      () => {
        const p = new URLSearchParams(window.location.search)
        const unreadOnly = (next.filter ?? filter) === 'unread'
        const page = next.filter ? 0 : (next.page ?? query.page)
        if (unreadOnly) p.set(STATE_PARAM, UNREAD)
        else p.delete(STATE_PARAM)
        if (page > 0) p.set(PAGE_PARAM, String(page + 1))
        else p.delete(PAGE_PARAM)
        return p
      },
      { replace: true },
    )
  return {
    inbox,
    now,
    filter,
    setFilter: (f: Filter) => go({ filter: f }),
    setPage: (page: number) => go({ page }),
    open,
    readAll,
  }
}
