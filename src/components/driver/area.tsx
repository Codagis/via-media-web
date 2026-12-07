import { endpoints } from '@/shared/api/endpoints'
import { hasAnyRole, useMe } from '@/shared/auth/session'
import { monthlyAmount, plusVat } from '@/shared/lib/format'
import { useQuery } from '@tanstack/react-query'

export const useIndependent = () => hasAnyRole(useMe().data, ['INDEPENDENT_DRIVER'])

export function useMonthly() {
  const independent = useIndependent()
  const profile = useQuery({ queryKey: ['my-profile'], queryFn: endpoints.myProfile, enabled: independent })
  return (c: Parameters<typeof monthlyAmount>[0]) => `${plusVat(monthlyAmount(c), profile.data?.vatRegime !== 'EXEMPT')} por mês`
}
