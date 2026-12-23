import { DesktopShell } from '@/components/layout/chrome'
import CampaignsPage from '@/pages/brand/campaigns'
import CompanyPage from '@/pages/brand/company'
import BrandPayPage from '@/pages/brand/payments-pay'
import CampaignDashboardPage from '@/pages/common/campaign-dashboard'
import ReportPage from '@/pages/common/campaign-report'
import ProblemPage from '@/pages/common/problem'
import ProblemsPage from '@/pages/common/problems'
import NotificationsPage from '@/pages/common/notifications'
import ProfilePage from '@/pages/common/profile'
import { Banknote, Building2, Megaphone, MessageSquareWarning } from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router'
import './style.css'

const nav = [
  { to: '/brand/campaigns', label: 'As minhas campanhas', icon: <Megaphone /> },
  { to: '/brand/payments', label: 'Pagamentos', icon: <Banknote />, children: [{ to: '/brand/payments/pay', label: 'A pagar' }] },
  { to: '/brand/problems', label: 'Problemas', icon: <MessageSquareWarning /> },
  { to: '/brand/company', label: 'Dados da empresa', icon: <Building2 /> },
]

export default function BrandArea() {
  return (
    <Routes>
      <Route element={<DesktopShell nav={nav} areaLabel="Marca" />}>
        <Route index element={<Navigate to="campaigns" replace />} />
        <Route path="campaigns" element={<CampaignsPage />} />
        <Route path="campaigns/:id" element={<CampaignDashboardPage brand />} />
        <Route path="campaigns/:id/report" element={<ReportPage brand />} />
        <Route path="payments" element={<Navigate to="/brand/payments/pay" replace />} />
        <Route path="payments/pay" element={<BrandPayPage />} />
        <Route path="payments/pay/:campaignId" element={<BrandPayPage />} />
        <Route path="problems" element={<ProblemsPage base="/brand" />} />
        <Route path="problems/:kind/:id" element={<ProblemPage base="/brand" />} />
        <Route path="company" element={<CompanyPage />} />
        <Route path="perfil" element={<ProfilePage />} />
        <Route path="notificacoes" element={<NotificationsPage />} />
      </Route>
    </Routes>
  )
}
