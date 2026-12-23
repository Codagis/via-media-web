import { usePlan } from '@/components/agency/plan'
import { hasAnyRole, useMe } from '@/shared/auth/session'

/** Estado e ações de AgencyArea. */
export function useAgencyArea() {
  const { data: me } = useMe()
  // O menu mostra só as funções do plano (a página da função bloqueada continua a explicar o que falta).
  const { has } = usePlan()
  return { me, has, admin: hasAnyRole(me, ['AGENCY_ADMIN']) }
}
