import { AreaGate } from '@/components/layout/AreaGate'
import AgencyArea from '@/layouts/agency'

export default function AgencyAreaRoute() {
  return (
    <AreaGate area="agency">
      <AgencyArea />
    </AreaGate>
  )
}
