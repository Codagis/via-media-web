import type { Perms, TeamRoleDef, User } from '@/shared/api/types'
import { BUILT_IN_ROLES, permsFromRoles } from '@/shared/lib/teamAccess'
import { getDb } from '../db'

const PLATFORM = ['PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE']
export const isTeam = (u: Pick<User, 'roles'>) => u.roles.some((r) => PLATFORM.includes(r))

/** Os cargos da equipa: os de base (Administração, Operações, Financeiro) entram na primeira vez. */
export function teamRolesOf(): TeamRoleDef[] {
  const d = getDb()
  d.teamRoles ??= BUILT_IN_ROLES.map((r) => ({ ...r, perms: { ...r.perms } }))
  return d.teamRoles
}

/** O cargo da pessoa: o que tem guardado ou, nas contas antigas, o de base que corresponde aos níveis que tinha. */
export function teamRoleOf(u: User): TeamRoleDef | undefined {
  const roles = teamRolesOf()
  if (u.teamRoleId) return roles.find((r) => r.id === u.teamRoleId)
  if (u.roles.includes('PLATFORM_ADMIN')) return roles.find((r) => r.id === 'admin')
  if (u.roles.includes('PLATFORM_FINANCE') && !u.roles.includes('PLATFORM_OPS')) return roles.find((r) => r.id === 'finance')
  if (u.roles.includes('PLATFORM_OPS') && !u.roles.includes('PLATFORM_FINANCE')) return roles.find((r) => r.id === 'ops')
  return undefined
}

/** O que a pessoa pode ver e gerir: as permissões ajustadas só para ela, as do cargo ou as dos níveis antigos. */
export function effectivePerms(u: User): Perms {
  if (u.perms) return u.perms
  if (u.teamRoleId) {
    const r = teamRolesOf().find((x) => x.id === u.teamRoleId)
    if (r) return r.perms
  }
  return permsFromRoles(u.roles)
}
