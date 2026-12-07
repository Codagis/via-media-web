import { useIndependent } from '@/components/driver/area'

/** Estado e ações de DriverArea. */
export function useDriverArea() {
  const independent = useIndependent()
  return { independent }
}
