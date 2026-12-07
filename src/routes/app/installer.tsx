import { AreaGate } from '@/components/layout/AreaGate'
import InstallerArea from '@/layouts/installer'

export default function InstallerAreaRoute() {
  return (
    <AreaGate area="installer">
      <InstallerArea />
    </AreaGate>
  )
}
