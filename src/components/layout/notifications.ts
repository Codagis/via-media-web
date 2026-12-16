import { endpoints, qk } from '@/shared/api/endpoints'
import type { Notification, NotificationInbox } from '@/shared/api/types'
import { withAllRead, withRead } from '@/shared/lib/notifications'
import { toast, useAction } from '@/shared/ui/feedback'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router'

/** A central de notificações (T-01.02) dentro da área aberta: /agency/notificacoes, /driver/notificacoes… */
export function useNotificationsPath() {
  const { pathname } = useLocation()
  return `/${pathname.split('/')[1]}/notificacoes`
}

/**
 * Abrir uma notificação (critério 2): fica lida logo, no sino e na página, e abre o item. O pedido à API segue
 * por trás; se falhar, a caixa volta ao que a API diz e aparece o erro.
 */
export function useNotificationActions() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const patch = (fn: (inbox: NotificationInbox) => NotificationInbox) =>
    qc.setQueriesData<NotificationInbox>({ queryKey: qk.notifications }, (old) => old && fn(old))
  const open = (n: Notification) => {
    if (!n.read) {
      patch((inbox) => withRead(inbox, n.id))
      endpoints
        .readNotification(n.id)
        .catch((e) => toast.fromError(e))
        .finally(() => qc.invalidateQueries({ queryKey: qk.notifications }))
    }
    if (n.link) navigate(n.link)
  }
  const readAll = useAction(() => endpoints.readAllNotifications(), { onSuccess: () => patch(withAllRead) })
  return { open, readAll }
}
