import { MobileShell } from '@/components/layout/chrome'
import ProblemPage from '@/pages/common/problem'
import ProblemsPage from '@/pages/common/problems'
import NotificationsPage from '@/pages/common/notifications'
import ProfilePage from '@/pages/common/profile'
import DriverCampaign from '@/pages/driver/campaign'
import DriverCampaigns from '@/pages/driver/campaigns'
import DriverHome from '@/pages/driver/home'
import DriverPayments from '@/pages/driver/payments'
import DriverData from '@/pages/driver/profile'
import Tracking from '@/pages/driver/tracking'
import { Banknote, House, Megaphone, MessageSquareWarning, Navigation, UserRound } from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router'
import { useDriverArea } from './container'
import './style.css'

export default function DriverArea() {
  // O motorista de frota não recebe da campanha: o carro é da frota, por isso não tem menu de pagamentos.
  const { independent } = useDriverArea()
  const nav = [
    { to: '/driver', label: 'Início', icon: <House />, end: true },
    { to: '/driver/campaigns', label: 'Campanhas', icon: <Megaphone /> },
    { to: '/driver/tracking', label: 'GPS', icon: <Navigation /> },
    ...(independent ? [{ to: '/driver/payments', label: 'Pagamentos', icon: <Banknote /> }] : []),
    ...(independent ? [{ to: '/driver/problems', label: 'Problemas', icon: <MessageSquareWarning /> }] : []),
    { to: '/driver/profile', label: 'Dados', icon: <UserRound /> },
  ]
  return (
    <Routes>
      <Route element={<MobileShell nav={nav} />}>
        <Route index element={<DriverHome />} />
        <Route path="campaigns" element={<DriverCampaigns />} />
        <Route path="campaigns/:id" element={<DriverCampaign />} />
        <Route path="tracking" element={<Tracking />} />
        <Route path="payments" element={independent ? <DriverPayments /> : <Navigate to="/driver" replace />} />
        <Route path="payments/:campaignId" element={independent ? <DriverPayments /> : <Navigate to="/driver" replace />} />
        <Route path="problems" element={<ProblemsPage base="/driver" />} />
        <Route path="problems/:kind/:id" element={<ProblemPage base="/driver" />} />
        <Route path="profile" element={<DriverData />} />
        <Route path="perfil" element={<ProfilePage />} />
        <Route path="notificacoes" element={<NotificationsPage />} />
        <Route path="*" element={<Navigate to="/driver" replace />} />
      </Route>
    </Routes>
  )
}
