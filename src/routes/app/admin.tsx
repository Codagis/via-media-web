import { AreaGate } from '@/components/layout/AreaGate'
import AdminArea from '@/layouts/admin'

export default function AdminAreaRoute() {
  return (
    <AreaGate area="admin">
      <AdminArea />
    </AreaGate>
  )
}
