import { AppealForm } from '@/components/account/AccountAlerts'
import { DemoPanel } from '@/components/layout/chrome'
import { dateTime, money } from '@/shared/lib/format'
import { Badge, Button, Card, CardBody, CardHeader, ErrorBox, Loading, Logo } from '@/shared/ui/kit'
import { Ban, LogOut } from 'lucide-react'
import { useBlockedAccountPage } from './container'
import './style.css'

export default function BlockedAccountPage() {
  const { me, info, block, logout } = useBlockedAccountPage()
  return (
    <div className="min-h-screen bg-surface">
      <header className="flex h-14 items-center justify-between border-b border-line bg-white px-4 md:px-8">
        <Logo variant="horizontal" className="h-6 w-auto" />
        <Button size="sm" variant="ghost" icon={<LogOut className="size-4" />} onClick={() => void logout()}>
          Terminar sessão
        </Button>
      </header>
      <main className="mx-auto w-full max-w-[760px] space-y-5 px-4 py-8">
        <div className="rounded-[14px] border-2 border-red-200 bg-red-50 p-5">
          <div className="flex items-start gap-3">
            <Ban className="mt-0.5 size-6 shrink-0 text-red-700" />
            <div>
              <h1 className="text-xl font-bold text-navy">A sua conta foi bloqueada</h1>
              <p className="mt-1 text-[14px] text-graphite">
                {me?.name}
                {me?.orgName && me.orgName !== me.name && ` · ${me.orgName}`}
              </p>
              <p className="mt-2 text-[14px] text-graphite">
                <strong>Motivo:</strong> {info.data?.reason || me?.statusReason || '—'}
              </p>
              <p className="mt-2 text-[13px] text-muted">
                Pode ver o histórico e os pagamentos pendentes, que são pagos normalmente. Não pode entrar em campanhas novas.
              </p>
            </div>
          </div>
        </div>
        {info.isLoading ? (
          <Loading />
        ) : info.isError ? (
          <div className="space-y-3">
            <ErrorBox error={info.error} />
            <Button size="sm" variant="secondary" onClick={() => void info.refetch()}>
              Tentar de novo
            </Button>
          </div>
        ) : (
          <>
            <Card>
              <CardHeader title="Pagamentos pendentes" />
              <CardBody className="text-[14px]">
                {info.data?.pendingPayments.count ? (
                  <p>
                    <strong>{info.data.pendingPayments.count}</strong> pagamento{info.data.pendingPayments.count === 1 ? '' : 's'} por receber, no total de{' '}
                    <strong>{money(info.data.pendingPayments.amount)}</strong> (sem IVA).
                  </p>
                ) : (
                  <p className="text-muted">Nada por receber.</p>
                )}
              </CardBody>
            </Card>
            {block && (
              <Card>
                <CardHeader title="A decisão" subtitle={`Enviada em ${dateTime(block.sentAt)}`} />
                <CardBody className="space-y-4 text-[13px]">
                  <p className="rounded-[10px] bg-surface p-3 whitespace-pre-line">{block.message}</p>
                  <AppealForm a={block} />
                </CardBody>
              </Card>
            )}
            {(info.data?.alerts.length ?? 0) > (block ? 1 : 0) && (
              <Card>
                <CardHeader title="Avisos anteriores" />
                <ul className="divide-y divide-line">
                  {info
                    .data!.alerts.filter((a) => a !== block)
                    .map((a) => (
                      <li key={a.id} className="px-5 py-3 text-[13px]">
                        <Badge tone={a.kind === 'BLOCK' ? 'red' : 'amber'}>{a.kind === 'BLOCK' ? 'Bloqueio' : 'Alerta'}</Badge>{' '}
                        <span className="text-muted">{dateTime(a.sentAt)}</span>
                        <span className="mt-1 block text-graphite">{a.reason}</span>
                      </li>
                    ))}
                </ul>
              </Card>
            )}
            <Card>
              <CardHeader title="Histórico da conta" subtitle="As últimas notificações." />
              {info.data?.history.length ? (
                <ul className="divide-y divide-line">
                  {info.data.history.map((h, i) => (
                    <li key={i} className="px-5 py-2.5 text-[13px]">
                      <span className="text-muted">{dateTime(h.at)}</span> · {h.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <CardBody className="text-[13px] text-muted">Sem registos.</CardBody>
              )}
            </Card>
          </>
        )}
      </main>
      <DemoPanel />
    </div>
  )
}
