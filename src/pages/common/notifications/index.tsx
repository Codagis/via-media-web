import { Pagination } from '@/components/common/listTools'
import { dateTime, relative } from '@/shared/lib/format'
import { Button, Card, cn, Empty, ErrorBox, Loading, PageHeader, Tabs } from '@/shared/ui/kit'
import { BellOff, CheckCheck, ChevronRight, RotateCcw } from 'lucide-react'
import { FILTERS, useNotificationsPage } from './container'
import './style.css'

/** Central de notificações (T-01.02): as não lidas em destaque, marcar uma ou todas como lidas e abrir o item. */
export default function NotificationsPage() {
  const { inbox, now, filter, setFilter, setPage, open, readAll } = useNotificationsPage()
  const data = inbox.data
  const unread = data?.unread ?? 0
  return (
    <div>
      <PageHeader
        title="Notificações"
        subtitle={unread > 0 ? `${unread} por ler` : 'Está tudo lido.'}
        actions={
          unread > 0 && (
            <Button variant="secondary" icon={<CheckCheck className="size-4" />} loading={readAll.isPending} onClick={() => readAll.mutate(undefined)}>
              Marcar todas como lidas
            </Button>
          )
        }
      />
      <Tabs tabs={FILTERS.map((f) => ({ ...f, count: f.id === 'unread' ? unread : undefined }))} value={filter} onChange={setFilter} />
      {inbox.isLoading && <Loading label="A carregar as notificações…" />}
      {inbox.error && !data && (
        <div className="space-y-3">
          <ErrorBox error={inbox.error} />
          <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={() => inbox.refetch()}>
            Tentar de novo
          </Button>
        </div>
      )}
      {data && (
        <Card className={cn('overflow-hidden', inbox.isPlaceholderData && 'opacity-60')}>
          {data.content.length === 0 && data.page > 0 && (
            <Empty title="Esta página já não tem notificações." action={<Button onClick={() => setPage(0)}>Ir para a primeira página</Button>} />
          )}
          {data.content.length === 0 && data.page === 0 && (
            <Empty
              icon={<BellOff className="size-5" />}
              title={filter === 'unread' ? 'Não tem notificações por ler.' : 'Ainda não tem notificações.'}
              action={filter === 'unread' && <Button onClick={() => setFilter('all')}>Ver todas</Button>}
            >
              Os avisos sobre as suas campanhas, pagamentos e documentos aparecem aqui.
            </Empty>
          )}
          <ul>
            {data.content.map((n) => (
              <li key={n.id} className="border-b border-line/60 last:border-b-0">
                <button
                  onClick={() => open(n)}
                  className={cn(
                    'flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface focus-visible:ring-2 focus-visible:ring-electric focus-visible:outline-none focus-visible:ring-inset md:px-5',
                    !n.read && 'bg-electric-50/50',
                  )}
                >
                  <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-electric')} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <span className={cn('text-sm text-navy', n.read ? 'font-medium' : 'font-bold')}>
                        {n.title}
                        {!n.read && <span className="sr-only"> (por ler)</span>}
                      </span>
                      <time dateTime={n.at} title={dateTime(n.at)} className="shrink-0 text-[12px] text-muted">
                        {relative(n.at, now)}
                      </time>
                    </span>
                    <span className="mt-0.5 block text-[13px] text-muted">{n.body}</span>
                  </span>
                  {n.link && <ChevronRight className="mt-1 size-4 shrink-0 text-muted" aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} size={data.size} total={data.totalElements} onChange={setPage} />
        </Card>
      )}
    </div>
  )
}
