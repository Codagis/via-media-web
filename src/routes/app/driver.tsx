import { AreaGate } from '@/components/layout/AreaGate'
import DriverArea from '@/layouts/driver'

export default function DriverAreaRoute() {
  return (
    <AreaGate area="driver">
      <DriverArea />
    </AreaGate>
  )
}
