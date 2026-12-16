import { MobileShell } from '@/components/layout/chrome'
import Campaigns from '@/pages/installer/campaigns'
import Companies from '@/pages/installer/companies'
import JobDetail from '@/pages/installer/job'
import Plates from '@/pages/installer/plates'
import NotificationsPage from '@/pages/common/notifications'
import ProfilePage from '@/pages/common/profile'
import { ClipboardCheck, ListChecks } from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router'
import './style.css'

const nav = [
  { to: '/installer', label: 'Trabalhos', icon: <ListChecks />, end: true },
  { to: '/installer/done', label: 'Concluídos', icon: <ClipboardCheck /> },
]

export default function InstallerArea() {
  return (
    <Routes>
      <Route element={<MobileShell nav={nav} />}>
        <Route index element={<Companies done={false} />} />
        <Route path="empresa/:agency" element={<Campaigns done={false} />} />
        <Route path="empresa/:agency/campanha/:campaign" element={<Plates done={false} />} />
        <Route path="done" element={<Companies done />} />
        <Route path="done/empresa/:agency" element={<Campaigns done />} />
        <Route path="done/empresa/:agency/campanha/:campaign" element={<Plates done />} />
        <Route path="jobs/:id" element={<JobDetail />} />
        <Route path="perfil" element={<ProfilePage />} />
        <Route path="notificacoes" element={<NotificationsPage />} />
        <Route path="*" element={<Navigate to="/installer" replace />} />
      </Route>
    </Routes>
  )
}
