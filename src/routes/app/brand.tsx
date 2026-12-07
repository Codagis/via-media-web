import { AreaGate } from '@/components/layout/AreaGate'
import BrandArea from '@/layouts/brand'

export default function BrandAreaRoute() {
  return (
    <AreaGate area="brand">
      <BrandArea />
    </AreaGate>
  )
}
