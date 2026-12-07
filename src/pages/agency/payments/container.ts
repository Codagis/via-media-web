import { useMe } from '@/shared/auth/session'
import { useSearchParams } from 'react-router'

/** Estado e ações de PaymentsIndex. */
export function usePaymentsIndex() {
  const { data: me } = useMe()
  const [search] = useSearchParams()
  return { me, search }
}
