import { useMe } from '@/shared/auth/session'

/** Estado e ações de AgencyArea. */
export function useAgencyArea() {
  const { data: me } = useMe()
  return { me }
}
