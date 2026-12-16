import { FIN, OPS } from '@/components/admin/area'
import { DesktopShell, type NavItem } from '@/components/layout/chrome'
import AccountPage from '@/pages/admin/account'
import Accounts from '@/pages/admin/accounts'
import Audit from '@/pages/admin/audit'
import CampaignValues from '@/pages/admin/campaigns'
import Cases from '@/pages/admin/cases'
import DocumentsPage from '@/pages/admin/documents'
import Operations from '@/pages/admin/operations'
import AdminDashboard from '@/pages/admin/overview'
import PayPayments from '@/pages/admin/payments-pay'
import ReceivePayments from '@/pages/admin/payments-receive'
import PlansPage from '@/pages/admin/plans'
import PaymentProofs from '@/pages/admin/proofs'
import AllReceipts from '@/pages/admin/receipts'
import TeamPage from '@/pages/admin/team'
import UsersPage from '@/pages/admin/users'
import VehicleCatalogPage from '@/pages/admin/vehicles'
import ProblemPage from '@/pages/common/problem'
import NotificationsPage from '@/pages/common/notifications'
import ProfilePage from '@/pages/common/profile'
import type { CurrentUser, Role } from '@/shared/api/types'
import { hasAnyRole } from '@/shared/auth/session'
import { areaOfPath } from '@/shared/lib/teamAccess'
import { Notice } from '@/shared/ui/kit'
import {
  Banknote,
  Car,
  CarFront,
  Eye,
  FileSearch,
  LayoutDashboard,
  Megaphone,
  MessageSquareWarning,
  Percent,
  ScrollText,
  UserCheck,
  UserCog,
  Users,
} from 'lucide-react'
import { Navigate, Outlet, Route, Routes } from 'react-router'
import { ALL, useAdminArea, useAreaGuard, useCasesRedirect, useOverview } from './container'
import './style.css'

const nav = [
  { to: '/admin', label: 'Painel', icon: <LayoutDashboard />, end: true, roles: ALL },
  { to: '/admin/accounts', label: 'Validar contas', icon: <UserCheck />, roles: OPS },
  { to: '/admin/users', label: 'Utilizadores', icon: <Users />, roles: ALL },
  // Quem trabalha no painel e com que nível de acesso: só a administração.
  { to: '/admin/team', label: 'Equipa', icon: <UserCog />, roles: ['PLATFORM_ADMIN'] as Role[] },
  { to: '/admin/documents', label: 'Documentos', icon: <FileSearch />, roles: OPS },
  { to: '/admin/vehicles', label: 'Veículos e modelos', icon: <CarFront />, roles: OPS },
  { to: '/admin/campaigns', label: 'Campanhas', icon: <Megaphone />, roles: ALL },
  {
    to: '/admin/payments',
    label: 'Pagamentos',
    icon: <Banknote />,
    roles: ['PLATFORM_FINANCE'] as Role[],
    children: [
      { to: '/admin/payments/receive', label: 'A receber' },
      { to: '/admin/payments/pay', label: 'A pagar' },
      { to: '/admin/payments/receipts', label: 'Recibos' },
      { to: '/admin/payments/proofs', label: 'Comprovativos' },
    ],
  },
  { to: '/admin/plans', label: 'Planos', icon: <Percent />, roles: FIN },
  { to: '/admin/operation', label: 'Operação', icon: <Car />, roles: OPS },
  // Igual aos outros perfis: um só menu Problemas (pagamentos, desistências e incidentes), com o número dos por resolver.
  { to: '/admin/problems', label: 'Problemas', icon: <MessageSquareWarning />, roles: ALL },
  { to: '/admin/audit', label: 'Auditoria', icon: <ScrollText />, roles: ALL },
]

const canOpen = (me: CurrentUser | undefined, to: string) => {
  const path = to.split('?')[0]
  // Equipa com cargo: o menu segue as permissões, área a área.
  if (me?.perms) {
    const area = areaOfPath(path)
    return !area || me.perms[area.key] !== 'none'
  }
  const item = nav.filter((n) => path === n.to || (n.to !== '/admin' && path.startsWith(`${n.to}/`))).sort((a, b) => b.to.length - a.to.length)[0]
  return hasAnyRole(me, item?.roles ?? ALL)
}

export default function AdminArea() {
  const { me, counts, cases } = useAdminArea()
  const menu: NavItem[] = nav
    .filter((n) => canOpen(me, n.to))
    .map((n) =>
      n.children
        ? {
            ...n,
            badge: counts.pay + counts.receive,
            children: n.children.map((c) => ({ ...c, badge: c.to.endsWith('/pay') ? counts.pay : c.to.endsWith('/receive') ? counts.receive : 0 })),
          }
        : n.to === '/admin/problems'
          ? { ...n, badge: cases }
          : n,
    )
  return (
    <Routes>
      <Route element={<DesktopShell nav={menu} areaLabel="Administração" />}>
        {/* O meu perfil e as notificações: para toda a equipa, qualquer que seja o cargo. */}
        <Route path="perfil" element={<ProfilePage />} />
        <Route path="notificacoes" element={<NotificationsPage />} />
        <Route element={<AreaGuard first={menu[0]?.to ?? '/admin'} />}>
          <Route index element={<Overview />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="users/:orgId" element={<AccountPage />} />
          <Route path="team" element={<TeamPage />} />
          <Route path="problems" element={<Cases />} />
          <Route path="problems/:kind/:id" element={<ProblemPage base="/admin" back="/admin/problems" />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="vehicles" element={<VehicleCatalogPage />} />
          <Route path="campaigns" element={<CampaignValues />} />
          <Route path="payments" element={<Navigate to="/admin/payments/receive" replace />} />
          <Route path="payments/receive" element={<ReceivePayments />} />
          <Route path="payments/receive/:campaignId" element={<ReceivePayments />} />
          <Route path="payments/pay" element={<PayPayments />} />
          <Route path="payments/pay/:campaignId" element={<PayPayments />} />
          <Route path="payments/receipts" element={<AllReceipts />} />
          <Route path="payments/proofs" element={<PaymentProofs />} />
          {/* Intervenientes e IBAN passou para dentro de Utilizadores. */}
          <Route path="organizations" element={<Navigate to="/admin/users" replace />} />
          <Route path="plans" element={<PlansPage />} />
          {/* Taxas de serviço passou a Planos (reunião de 27/11). */}
          <Route path="pricing" element={<Navigate to="/admin/plans" replace />} />
          <Route path="operation" element={<Operations />} />
          {/* Casos passou a Problemas: os links antigos (avisos, guias) continuam a abrir a aba certa. */}
          <Route path="cases" element={<CasesRedirect />} />
          <Route path="audit" element={<Audit />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Route>
    </Routes>
  )
}

function AreaGuard({ first }: { first: string }) {
  const { me, pathname, area } = useAreaGuard()
  if (me?.perms && area && me.perms[area.key] === 'none') return pathname === first ? <Outlet /> : <Navigate to={first} replace />
  const readOnly = !!me?.perms && !!area?.manage && me.perms[area.key] === 'view'
  return (
    <>
      {readOnly && (
        <Notice tone="neutral" className="mb-4" icon={<Eye className="size-4" />} title="Só consulta">
          O seu cargo ({me?.teamRole}) deixa ver {area!.label}, mas não alterar. Para {area!.manage!.charAt(0).toLowerCase() + area!.manage!.slice(1)}, peça à
          administração.
        </Notice>
      )}
      <Outlet />
    </>
  )
}

function Overview() {
  const { me } = useOverview()
  return <AdminDashboard canOpen={(to) => canOpen(me, to)} />
}

function CasesRedirect() {
  const { tab } = useCasesRedirect()
  return <Navigate to={`/admin/problems?tab=${tab === 'i' || tab === 'p' || tab === 'a' ? tab : 'w'}`} replace />
}
