import { AccountAlertBanner } from '@/components/account/AccountAlerts'
import { AccountNotice } from '@/components/account/AccountNotice'
import { useNotificationActions, useNotificationsPath } from '@/components/layout/notifications'
import { API_MODE } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import { logout as oidcLogout, type EndReason } from '@/shared/auth/oidc'
import { useMe } from '@/shared/auth/session'
import { useClock, useNow } from '@/shared/lib/clock'
import { BELL_SIZE, REFRESH_MS, unreadLabel } from '@/shared/lib/notifications'
import { dateTime, relative, ROLE } from '@/shared/lib/format'
import { toast, confirmAction } from '@/shared/ui/feedback'
import { cn, Logo } from '@/shared/ui/kit'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, CircleUserRound, Clock, FastForward, LogOut, Menu, RotateCcw, Undo2, Users, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'

export interface NavItem {
  to: string
  label: string
  icon: ReactNode
  end?: boolean
  /** Submenus, mostrados por baixo do item, com recuo. */
  children?: { to: string; label: string; badge?: number }[]
  /** O número ao lado do item (o que está por fazer). Problemas conta sozinho. */
  badge?: number
}

/** O meu perfil (T-01.01) dentro da área aberta: /agency/perfil, /driver/perfil… */
export function useProfilePath() {
  const { pathname } = useLocation()
  return `/${pathname.split('/')[1]}/perfil`
}

/** Termina a sessão e volta ao login, com o motivo (ex.: `sessoes-terminadas`) quando há um. */
export function useLogout() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  return async (reason?: EndReason) => {
    // API real: termina a sessão também no Keycloak (volta à página de login).
    if (API_MODE === 'http') return oidcLogout(reason)
    await endpoints.logout().catch(() => null)
    qc.clear()
    navigate(reason ? `/login?motivo=${reason}` : '/login', { replace: true })
  }
}

export function NotificationsBell({ dark }: { dark?: boolean }) {
  const [open, setOpen] = useState(false)
  const now = useNow()
  const allPath = useNotificationsPath()
  const actions = useNotificationActions()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: qk.notificationInbox({ page: 0, size: BELL_SIZE }),
    queryFn: () => endpoints.notifications({ page: 0, size: BELL_SIZE }),
    refetchInterval: REFRESH_MS,
  })
  const unread = data?.unread ?? 0
  const close = () => setOpen(false)
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'relative grid size-9 place-items-center rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-electric focus-visible:outline-none',
          dark ? 'text-white/85 hover:bg-white/10' : 'text-graphite hover:bg-navy/5',
        )}
        aria-label={`Notificações (${unread} por ler)`}
        aria-expanded={open}
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-turquoise px-1 text-[10px] font-bold text-navy">
            {unreadLabel(unread)}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={close} />
          <div
            className="absolute right-0 z-40 mt-2 w-[min(92vw,380px)] overflow-hidden rounded-xl border border-line bg-white text-navy shadow-xl"
            onKeyDown={(e) => e.key === 'Escape' && close()}
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <span className="text-sm font-bold">Notificações</span>
              {unread > 0 && (
                <button
                  className="text-[12px] font-semibold text-electric"
                  disabled={actions.readAll.isPending}
                  onClick={() => actions.readAll.mutate(undefined)}
                >
                  Marcar todas como lidas
                </button>
              )}
            </div>
            <ul className="max-h-[60vh] overflow-y-auto">
              {isLoading && <li className="px-4 py-6 text-center text-sm text-muted">A carregar…</li>}
              {error && (
                <li className="px-4 py-6 text-center text-sm text-bad">
                  Não foi possível carregar as notificações.{' '}
                  <button className="font-semibold text-electric underline" onClick={() => refetch()}>
                    Tentar de novo
                  </button>
                </li>
              )}
              {data?.content.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">Sem notificações.</li>}
              {data?.content.map((n) => (
                <li key={n.id}>
                  <button
                    className={cn('block w-full border-b border-line/60 px-4 py-3 text-left hover:bg-surface', !n.read && 'bg-electric-50/50')}
                    onClick={() => {
                      close()
                      actions.open(n)
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                        {!n.read && <span className="size-1.5 shrink-0 rounded-full bg-electric" aria-label="Por ler" />}
                        {n.title}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted">{relative(n.at, now)}</span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-muted">{n.body}</p>
                  </button>
                </li>
              ))}
            </ul>
            <Link
              to={allPath}
              onClick={close}
              className="block border-t border-line px-4 py-2.5 text-center text-[13px] font-semibold text-electric hover:bg-surface"
            >
              Ver todas as notificações
            </Link>
          </div>
        </>
      )}
    </div>
  )
}

export function DemoPanel() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const qc = useQueryClient()
  const navigate = useNavigate()
  const setServerNow = useClock((s) => s.setServerNow)
  const now = useNow(10_000)
  const clock = useQuery({ queryKey: ['mock-clock'], queryFn: endpoints.clock, enabled: open && API_MODE === 'mock' })
  const steps = clock.data?.undo ?? 0
  const nextSteps = useQuery({
    queryKey: ['mock-next-steps'],
    queryFn: endpoints.campaignNextSteps,
    enabled: open && API_MODE === 'mock',
    placeholderData: (prev) => prev,
  })
  const [campaignId, setCampaignId] = useState('')
  if (API_MODE !== 'mock') return null
  const chosen = nextSteps.data?.find((s) => s.campaignId === campaignId) ?? nextSteps.data?.[0]
  const goNext = async () => {
    if (!chosen) return
    setBusy(true)
    try {
      const r = await endpoints.clockNext(chosen.campaignId)
      setServerNow(r.now)
      await qc.invalidateQueries()
      toast.info(r.label, `${chosen.title}. Agora: ${dateTime(r.now)}. Os agendamentos correram.`)
    } catch (e) {
      toast.fromError(e)
    } finally {
      setBusy(false)
    }
  }
  const back = async () => {
    setBusy(true)
    try {
      const r = await endpoints.clockBack()
      setServerNow(r.now)
      await qc.invalidateQueries()
      toast.info(`Relógio de volta a ${dateTime(r.now)}`, 'O último avanço foi desfeito, com o que aconteceu depois dele.')
    } catch (e) {
      toast.fromError(e)
    } finally {
      setBusy(false)
    }
  }
  const advance = async (hours: number) => {
    setBusy(true)
    try {
      const r = await endpoints.advanceClock(hours)
      setServerNow(r.now)
      await qc.invalidateQueries()
      toast.info(`Relógio avançado ${hours >= 24 ? `${hours / 24} dia(s)` : `${hours} h`}`, `Agora: ${dateTime(r.now)}. Os agendamentos correram.`)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="no-print fixed right-4 bottom-20 z-40 md:bottom-4">
      {open ? (
        <div className="w-72 rounded-2xl border border-line bg-white p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[12px] font-bold tracking-wide text-electric uppercase">Modo demonstração</span>
            <button onClick={() => setOpen(false)} className="text-muted hover:text-navy" aria-label="Fechar">
              <X className="size-4" />
            </button>
          </div>
          <div className="mb-3 rounded-lg bg-surface px-3 py-2">
            <div className="text-[11px] font-semibold text-muted">Relógio simulado</div>
            <div className="tabular text-sm font-bold">{dateTime(new Date(now).toISOString())}</div>
          </div>
          <div className="mb-3 grid grid-cols-3 gap-1.5">
            {[
              [6, '+6 h'],
              [12, '+12 h'],
              [24, '+1 dia'],
              [72, '+3 dias'],
              [168, '+7 dias'],
              [720, '+30 dias'],
            ].map(([h, l]) => (
              <button
                key={h}
                disabled={busy}
                onClick={() => advance(h as number)}
                className="rounded-lg border border-line py-1.5 text-[12px] font-semibold hover:border-electric hover:text-electric disabled:opacity-50"
              >
                {l}
              </button>
            ))}
          </div>
          {/* Avançar uma campanha até ao próximo passo, sem contar dias à mão. */}
          {!!nextSteps.data?.length && (
            <div className="mb-3 rounded-lg border border-line p-2">
              <div className="mb-1.5 text-[11px] font-semibold text-muted">Próximo passo de uma campanha</div>
              <select
                aria-label="Campanha"
                className="mb-1.5 w-full rounded-md border border-line bg-white px-2 py-1.5 text-[12px]"
                value={chosen?.campaignId ?? ''}
                onChange={(e) => setCampaignId(e.target.value)}
              >
                {nextSteps.data.map((s) => (
                  <option key={s.campaignId} value={s.campaignId}>
                    {s.title}
                  </option>
                ))}
              </select>
              <p className="mb-1.5 text-[11px] text-graphite">{chosen?.label}</p>
              <button
                disabled={busy || !chosen?.at}
                onClick={goNext}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-electric py-1.5 text-[12px] font-semibold text-white hover:bg-electric/90 disabled:opacity-50"
              >
                <FastForward className="size-3.5" /> {chosen?.at ? `Ir para ${dateTime(chosen.at)}` : 'Depende de uma ação'}
              </button>
            </div>
          )}
          <button
            disabled={busy || !steps}
            onClick={back}
            title="Desfaz o último avanço do relógio e o que aconteceu depois dele (até 5 avanços)."
            className="mb-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-line py-1.5 text-[12px] font-semibold hover:border-electric hover:text-electric disabled:opacity-50"
          >
            <Undo2 className="size-3.5" /> Voltar ao momento anterior{steps ? ` (${steps})` : ''}
          </button>
          <div className="grid gap-1.5">
            <button
              onClick={() => navigate('/login')}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] font-semibold hover:bg-surface"
            >
              <Users className="size-4 text-electric" /> Trocar de perfil
            </button>
            <button
              onClick={async () => {
                if (!(await confirmAction({ title: 'Repor todos os dados de demonstração?', confirmLabel: 'Repor', danger: true }))) return
                await endpoints.resetDemo()
                setServerNow(new Date().toISOString())
                qc.clear()
                navigate('/login')
              }}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] font-semibold hover:bg-surface"
            >
              <RotateCcw className="size-4 text-electric" /> Repor dados de demonstração
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 rounded-full bg-navy px-4 py-2.5 text-[13px] font-semibold text-white shadow-lg hover:bg-navy-700"
        >
          <Clock className="size-4 text-turquoise" />
          Demo <FastForward className="size-3.5 opacity-70" />
        </button>
      )}
    </div>
  )
}

export function useWhiteLabelColors(primary?: string, secondary?: string) {
  useEffect(() => {
    if (!primary || !secondary) return
    const root = document.documentElement.style
    const vars: Record<string, string> = {
      '--color-electric': primary,
      '--color-royal': primary,
      '--color-electric-50': `color-mix(in srgb, ${primary} 9%, white)`,
      '--color-electric-100': `color-mix(in srgb, ${primary} 18%, white)`,
      '--color-navy': secondary,
      '--color-navy-700': `color-mix(in srgb, ${secondary} 88%, white)`,
    }
    for (const [k, v] of Object.entries(vars)) root.setProperty(k, v)
    return () => {
      for (const k of Object.keys(vars)) root.removeProperty(k)
    }
  }, [primary, secondary])
}

export function useOpenProblems(nav: NavItem[]) {
  const enabled = nav.some((n) => n.to.endsWith('/problems'))
  const { data } = useQuery({ queryKey: qk.issues, queryFn: endpoints.paymentIssues, enabled, refetchInterval: 60_000 })
  return (data ?? []).filter((r) => r.status !== 'RESOLVED').length
}

export function NavCount({ n, className }: { n: number; className?: string }) {
  if (!n) return null
  return (
    <span
      aria-label={`${n} por resolver`}
      className={cn('grid h-5 min-w-5 place-items-center rounded-full bg-bad px-1.5 text-[11px] leading-none font-bold text-white', className)}
    >
      {n > 99 ? '99+' : n}
    </span>
  )
}

export function DesktopShell({ nav, areaLabel }: { nav: NavItem[]; areaLabel: string }) {
  const { data: me } = useMe()
  const logout = useLogout()
  const profilePath = useProfilePath()
  const [mobileOpen, setMobileOpen] = useState(false)
  const problems = useOpenProblems(nav)
  const label = me?.whiteLabel
  useWhiteLabelColors(label?.primaryColor, label?.secondaryColor)
  const sidebar = (
    <div className="flex h-full flex-col bg-navy text-white">
      <div className="px-5 pt-6 pb-5">
        {label?.logoUrl ? (
          <img src={label.logoUrl} alt={me?.orgName} className="h-12 w-auto max-w-[180px] rounded-md bg-white object-contain p-1" />
        ) : (
          <Logo variant="inverse" className="h-9 w-auto" />
        )}
        <div className="mt-4 brand-ribbon w-10 rounded-full" />
        <div className="mt-3 text-[11px] font-bold tracking-[0.12em] text-turquoise uppercase">{areaLabel}</div>
      </div>
      <nav className="flex-1 space-y-0.5 px-3">
        {nav.map((n) => (
          <div key={n.to}>
            <NavLink
              to={n.to}
              end={n.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm font-medium transition-colors',
                  // Com submenus, o destaque fica no submenu aberto.
                  isActive
                    ? n.children
                      ? 'text-white'
                      : 'bg-white/10 text-white shadow-[inset_3px_0_0_#57D5FD]'
                    : 'text-white/70 hover:bg-white/5 hover:text-white',
                )
              }
            >
              <span className="size-[18px] [&>svg]:size-[18px]">{n.icon}</span>
              {n.label}
              <NavCount n={(n.to.endsWith('/problems') ? problems : 0) + (n.badge ?? 0)} className="ml-auto" />
            </NavLink>
            {n.children && (
              <div className="mt-0.5 space-y-0.5">
                {n.children.map((c) => (
                  <NavLink
                    key={c.to}
                    to={c.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center rounded-[10px] py-2 pr-3 pl-[42px] text-[13px] font-medium transition-colors',
                        isActive ? 'bg-white/10 text-white shadow-[inset_3px_0_0_#57D5FD]' : 'text-white/60 hover:bg-white/5 hover:text-white',
                      )
                    }
                  >
                    {c.label}
                    <NavCount n={c.badge ?? 0} className="ml-auto" />
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>
      {me && (
        <div className="m-3 rounded-xl bg-white/[0.06] p-3">
          <div className="text-sm font-semibold">{me.name}</div>
          <div className="truncate text-[12px] text-white/60">
            {me.teamRole ?? ROLE[me.roles[0]]} · {me.orgName}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            <Link
              to={profilePath}
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-1.5 text-[12px] font-semibold text-turquoise hover:text-white"
            >
              <CircleUserRound className="size-3.5" /> O meu perfil
            </Link>
            <button onClick={() => logout()} className="flex items-center gap-1.5 text-[12px] font-semibold text-turquoise hover:text-white">
              <LogOut className="size-3.5" /> Terminar sessão
            </button>
          </div>
        </div>
      )}
    </div>
  )
  return (
    <div className="min-h-screen md:grid md:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-screen md:block">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-navy/50" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[260px]">{sidebar}</div>
        </div>
      )}
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-white/85 px-4 backdrop-blur md:px-8">
          <button className="rounded-lg p-1.5 md:hidden" onClick={() => setMobileOpen(true)} aria-label="Menu">
            <Menu className="size-5" />
          </button>
          <Logo variant="horizontal" className="h-6 w-auto md:hidden" />
          <div className="hidden text-[13px] text-muted md:block">{me?.orgName}</div>
          <NotificationsBell />
        </header>
        <main className="mx-auto w-full max-w-[1240px] px-4 py-6 md:px-8 md:py-8">
          <AccountNotice />
          <AccountAlertBanner />
          <Outlet />
        </main>
      </div>
      <DemoPanel />
    </div>
  )
}

export function MobileShell({ nav }: { nav: NavItem[] }) {
  const { data: me } = useMe()
  const problems = useOpenProblems(nav)
  const logout = useLogout()
  const profilePath = useProfilePath()
  return (
    <div className="min-h-screen bg-[#e9edf5]">
      <div className="phone-frame mx-auto flex min-h-screen max-w-[480px] flex-col bg-surface shadow-[0_0_0_1px_rgba(4,20,45,.06)]">
        <header className="sticky top-0 z-20 bg-navy px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3 text-white">
          <div className="flex items-center justify-between">
            <Logo variant="inverse" className="h-7 w-auto" />
            <div className="flex items-center gap-1">
              <NotificationsBell dark />
              <Link to={profilePath} className="grid size-9 place-items-center rounded-lg text-white/80 hover:bg-white/10" aria-label="O meu perfil">
                <CircleUserRound className="size-[18px]" />
              </Link>
              <button
                onClick={() => logout()}
                className="grid size-9 place-items-center rounded-lg text-white/80 hover:bg-white/10"
                aria-label="Terminar sessão"
              >
                <LogOut className="size-[18px]" />
              </button>
            </div>
          </div>
          {me && (
            <div className="mt-3 text-[13px] text-white/70">
              Olá, <span className="font-semibold text-white">{me.name.split(' ')[0]}</span> · {ROLE[me.roles[0]]}
            </div>
          )}
        </header>
        <main className="flex-1 px-4 pt-4 pb-28">
          <AccountNotice />
          <AccountAlertBanner />
          <Outlet />
        </main>
        <nav
          className="fixed bottom-0 left-1/2 z-30 grid w-full max-w-[480px] -translate-x-1/2 border-t border-line bg-white pb-[env(safe-area-inset-bottom)]"
          style={{ gridTemplateColumns: `repeat(${nav.length}, 1fr)` }}
        >
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold', isActive ? 'text-electric' : 'text-muted')}
            >
              <span className="relative [&>svg]:size-[22px]">
                {n.icon}
                <NavCount n={(n.to.endsWith('/problems') ? problems : 0) + (n.badge ?? 0)} className="absolute -top-1.5 -right-2.5" />
              </span>
              {n.label}
            </NavLink>
          ))}
        </nav>
      </div>
      <DemoPanel />
    </div>
  )
}
