import { endpoints, qk } from '@/shared/api/endpoints'
import type { Organization, User } from '@/shared/api/types'
import { useQuery } from '@tanstack/react-query'

export type AdminUser = User & { orgName: string; reputation: number | null; /** Motivo do alerta de suspensão em vigor. */ warning?: string | null }

export type Kind = 'TEAM' | 'AGENCY' | 'DIRECT_BRAND' | 'BRAND' | 'FLEET' | 'INDEPENDENT' | 'INSTALLER'

export const KIND: Record<Kind, string> = {
  TEAM: 'Equipa Via Media',
  AGENCY: 'Agência',
  DIRECT_BRAND: 'Marca (contrato direto)',
  BRAND: 'Marca',
  FLEET: 'Frota',
  INDEPENDENT: 'Motorista independente',
  INSTALLER: 'Instalador',
}

export function kindOf(o: Organization): Kind {
  switch (o.type) {
    case 'PLATFORM':
      return 'TEAM'
    case 'AGENCY':
      return o.directBrand ? 'DIRECT_BRAND' : 'AGENCY'
    case 'ADVERTISER':
      return 'BRAND'
    case 'FLEET':
      return 'FLEET'
    case 'INDEPENDENT':
      return 'INDEPENDENT'
    default:
      return 'INSTALLER'
  }
}

export const receives = (o: Organization) => ['AGENCY', 'PLATFORM', 'FLEET', 'INDEPENDENT'].includes(o.type)

export const USERS = [...qk.admin, 'users']

export const ORGS = [...qk.admin, 'orgs']

export function useAccounts() {
  const users = useQuery({ queryKey: USERS, queryFn: endpoints.users })
  const orgs = useQuery({ queryKey: ORGS, queryFn: endpoints.organizations })
  return { users: users.data ?? [], orgs: orgs.data ?? [], loading: users.isLoading || orgs.isLoading }
}
