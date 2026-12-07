import { AreaGate } from '@/components/layout/AreaGate'
import FleetArea from '@/layouts/fleet'

export default function FleetAreaRoute() {
  return (
    <AreaGate area="fleet">
      <FleetArea />
    </AreaGate>
  )
}
