import { DesktopShell } from '@/components/layout/chrome'
import CampaignFormPage from '@/pages/agency/campaign-form'
import CampaignsPage from '@/pages/agency/campaigns'
import ClientsPage from '@/pages/agency/clients'
import CompanyPage from '@/pages/agency/company'
import InstallersPage from '@/pages/agency/installers'
import InventoryPage from '@/pages/agency/inventory'
import PaymentsIndex from '@/pages/agency/payments'
import PayPage from '@/pages/agency/payments-pay'
import ReceivePage from '@/pages/agency/payments-receive'
import PlanPage from '@/pages/agency/plan'
import SettingsPage from '@/pages/agency/settings'
import CampaignDashboardPage from '@/pages/common/campaign-dashboard'
import ReportPage from '@/pages/common/campaign-report'
import ProblemPage from '@/pages/common/problem'
import ProblemsPage from '@/pages/common/problems'
import NotificationsPage from '@/pages/common/notifications'
import ProfilePage from '@/pages/common/profile'
import { Banknote, Building2, CreditCard, Layers, Megaphone, MessageSquareWarning, Plus, SlidersHorizontal, Store, Wrench } from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router'
import { useAgencyArea } from './container'
import './style.css'

export default function AgencyArea() {
  const { me, has, admin } = useAgencyArea()
  // A marca com contrato direto lança as próprias campanhas: não tem clientes a quem cobrar.
  const nav = [
    { to: '/agency/campaigns', label: 'Campanhas', icon: <Megaphone /> },
    ...(me?.directBrand ? [] : [{ to: '/agency/clients', label: 'Clientes', icon: <Store /> }]),
    ...(has('INSTALLERS') ? [{ to: '/agency/installers', label: 'Instaladores', icon: <Wrench /> }] : []),
    { to: '/agency/inventory', label: 'Inventário potencial', icon: <Layers /> },
    { to: '/agency/campaigns/new', label: 'Nova campanha', icon: <Plus />, end: true },
    {
      to: '/agency/payments',
      label: 'Pagamentos',
      icon: <Banknote />,
      // Dois submenus: o que recebe das marcas e o que paga. A marca com contrato direto só paga.
      children: me?.directBrand
        ? undefined
        : [
            { to: '/agency/payments/receive', label: 'A receber' },
            { to: '/agency/payments/pay', label: 'A pagar' },
          ],
    },
    { to: '/agency/problems', label: 'Problemas', icon: <MessageSquareWarning /> },
    { to: '/agency/plan', label: 'O meu plano', icon: <CreditCard /> },
    ...(admin ? [{ to: '/agency/company', label: 'Dados da empresa', icon: <Building2 /> }] : []),
    { to: '/agency/settings', label: 'Padrões da empresa', icon: <SlidersHorizontal /> },
  ]
  return (
    <Routes>
      <Route element={<DesktopShell nav={nav} areaLabel={me?.directBrand ? 'Marca' : 'Agência'} />}>
        <Route index element={<Navigate to="campaigns" replace />} />
        <Route path="clients" element={<ClientsPage />} />
        <Route path="installers" element={<InstallersPage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="payments" element={<PaymentsIndex />} />
        <Route path="payments/receive" element={<ReceivePage />} />
        <Route path="payments/receive/:campaignId" element={<ReceivePage />} />
        <Route path="payments/pay" element={<PayPage />} />
        <Route path="payments/pay/:campaignId" element={<PayPage />} />
        <Route path="problems" element={<ProblemsPage base="/agency" />} />
        <Route path="problems/:kind/:id" element={<ProblemPage base="/agency" />} />
        <Route path="plan" element={<PlanPage />} />
        <Route path="company" element={<CompanyPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="perfil" element={<ProfilePage />} />
        <Route path="notificacoes" element={<NotificationsPage />} />
        <Route path="campaigns" element={<CampaignsPage />} />
        <Route path="campaigns/new" element={<CampaignFormPage />} />
        <Route path="campaigns/:id/edit" element={<CampaignFormPage />} />
        <Route path="campaigns/:id" element={<CampaignDashboardPage />} />
        <Route path="campaigns/:id/report" element={<ReportPage />} />
      </Route>
    </Routes>
  )
}
