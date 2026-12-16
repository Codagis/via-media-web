import { PAY, RECEIVE } from '@/components/fleet/area'
import { DesktopShell } from '@/components/layout/chrome'
import ProblemPage from '@/pages/common/problem'
import ProblemsPage from '@/pages/common/problems'
import NotificationsPage from '@/pages/common/notifications'
import ProfilePage from '@/pages/common/profile'
import FleetCampaignDetail from '@/pages/fleet/campaign'
import FleetCampaigns from '@/pages/fleet/campaigns'
import CompanyPage from '@/pages/fleet/company'
import DriversPage from '@/pages/fleet/drivers'
import FleetHome from '@/pages/fleet/home'
import ReceivePage from '@/pages/fleet/payments-receive'
import RepasseCampaignPage from '@/pages/fleet/repasse-campaign'
import RepassesPage from '@/pages/fleet/repasses'
import VehiclesPage from '@/pages/fleet/vehicles'
import { Banknote, Building2, Car, LayoutDashboard, Megaphone, MessageSquareWarning, Users } from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router'
import { useFleetArea, useOldRepasse } from './container'
import './style.css'

const NAV = [
  { to: '/fleet', label: 'Painel', icon: <LayoutDashboard />, end: true },
  { to: '/fleet/campaigns', label: 'Campanhas', icon: <Megaphone /> },
  { to: '/fleet/vehicles', label: 'Veículos', icon: <Car /> },
  { to: '/fleet/drivers', label: 'Motoristas', icon: <Users /> },
  { to: '/fleet/payments', label: 'Pagamentos', icon: <Banknote /> },
  { to: '/fleet/problems', label: 'Problemas', icon: <MessageSquareWarning /> },
  { to: '/fleet/company', label: 'Empresa', icon: <Building2 /> },
]

export default function FleetArea() {
  // Pagamentos: A receber (da Via Media ou da agência) e A pagar (os repasses aos motoristas). Os repasses são
  // opcionais: A pagar só aparece se a frota os usar.
  const { company } = useFleetArea()
  const nav = NAV.map((n) =>
    n.to === '/fleet/payments'
      ? {
          ...n,
          children: [{ to: RECEIVE, label: 'A receber' }, ...(company.data?.payoutTracking ? [{ to: PAY, label: 'A pagar' }] : [])],
        }
      : n,
  )
  return (
    <Routes>
      <Route element={<DesktopShell nav={nav} areaLabel="Frota" />}>
        <Route index element={<FleetHome />} />
        <Route path="campaigns" element={<FleetCampaigns />} />
        <Route path="campaigns/:id" element={<FleetCampaignDetail />} />
        <Route path="vehicles" element={<VehiclesPage />} />
        <Route path="drivers" element={<DriversPage />} />
        <Route path="payments" element={<Navigate to={RECEIVE} replace />} />
        <Route path="payments/receive" element={<ReceivePage />} />
        <Route path="problems" element={<ProblemsPage base="/fleet" />} />
        <Route path="problems/:kind/:id" element={<ProblemPage base="/fleet" />} />
        <Route path="payments/receive/:campaignId" element={<ReceivePage />} />
        <Route path="payments/pay" element={<RepassesPage />} />
        <Route path="payments/pay/:campaignId" element={<RepasseCampaignPage />} />
        {/* Endereços antigos dos repasses. */}
        <Route path="repasses" element={<Navigate to={PAY} replace />} />
        <Route path="repasses/:id" element={<OldRepasse />} />
        <Route path="company" element={<CompanyPage />} />
        <Route path="perfil" element={<ProfilePage />} />
        <Route path="notificacoes" element={<NotificationsPage />} />
        <Route path="*" element={<Navigate to="/fleet" replace />} />
      </Route>
    </Routes>
  )
}

function OldRepasse() {
  const { id } = useOldRepasse()
  return <Navigate to={`${PAY}/${id}`} replace />
}
