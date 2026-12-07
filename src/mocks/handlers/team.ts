import type { AccessLevel, Perms, TeamRoleDef } from '@/shared/api/types'
import { AREAS, rolesFromPerms } from '@/shared/lib/teamAccess'
import { audit, getDb, newId } from '../db'
import { effectivePerms, isTeam, teamRoleOf, teamRolesOf } from '../domain/team'
import { badRequest, conflict, find, requireRoles, route } from './http'

const LEVELS: AccessLevel[] = ['none', 'view', 'manage']

/** Permissões válidas: cada área com um nível; "Gerir" só onde há alguma coisa para gerir. */
export function cleanPerms(raw: unknown): Perms {
  const src = (raw ?? {}) as Record<string, unknown>
  const out = {} as Perms
  for (const a of AREAS) {
    const v = LEVELS.includes(src[a.key] as AccessLevel) ? (src[a.key] as AccessLevel) : 'none'
    out[a.key] = v === 'manage' && !a.manage ? 'view' : v
  }
  if (AREAS.every((a) => out[a.key] === 'none')) throw badRequest('Verifique os campos.', { perms: 'Marque pelo menos uma área.' })
  return out
}

/** Quando as permissões de um cargo mudam, quem o tem (sem ajustes próprios) passa a ter os acessos novos. */
function syncRoleHolders(role: TeamRoleDef) {
  for (const u of getDb().users) if (u.teamRoleId === role.id && !u.perms) u.roles = rolesFromPerms(role.perms)
}

const holders = (id: string) => getDb().users.filter((u) => isTeam(u) && teamRoleOf(u)?.id === id).length

export const teamHandlers = [
  route.get('/admin/team-roles', ({ user }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    return teamRolesOf().map((r) => ({ ...r, people: holders(r.id) }))
  }),

  route.post('/admin/team-roles', ({ user, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const name = String(body?.name ?? '').trim()
    if (name.length < 3) throw badRequest('Verifique os campos.', { name: 'Dê um nome ao cargo.' })
    if (teamRolesOf().some((r) => r.name.toLowerCase() === name.toLowerCase()))
      throw badRequest('Verifique os campos.', { name: 'Já existe um cargo com este nome.' })
    const role: TeamRoleDef = { id: newId(), name, description: String(body?.description ?? '').trim(), builtIn: false, perms: cleanPerms(body?.perms) }
    teamRolesOf().push(role)
    audit(user.name, 'team_role.create', `team_role/${role.id}`, null, role)
    return role
  }),

  route.put('/admin/team-roles/:id', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const role = find(teamRolesOf(), params.id, 'Cargo')
    const name = String(body?.name ?? '').trim()
    if (name.length < 3) throw badRequest('Verifique os campos.', { name: 'Dê um nome ao cargo.' })
    if (teamRolesOf().some((r) => r.id !== role.id && r.name.toLowerCase() === name.toLowerCase()))
      throw badRequest('Verifique os campos.', { name: 'Já existe um cargo com este nome.' })
    const perms = cleanPerms(body?.perms)
    const me = getDb().users.find((u) => u.id === user.id)
    if (me && !me.perms && me.teamRoleId === role.id && perms.team !== 'manage')
      throw badRequest('Verifique os campos.', { perms: 'É o seu cargo: não pode tirar a si próprio a gestão da Equipa.' })
    const before = { ...role, perms: { ...role.perms } }
    Object.assign(role, { name, description: String(body?.description ?? '').trim(), perms })
    syncRoleHolders(role)
    audit(user.name, 'team_role.update', `team_role/${role.id}`, before, role)
    return role
  }),

  route.delete('/admin/team-roles/:id', ({ user, params }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const d = getDb()
    const role = find(teamRolesOf(), params.id, 'Cargo')
    if (role.builtIn) throw conflict('Os cargos de base não se apagam: ajuste as permissões.')
    const n = holders(role.id)
    if (n) throw conflict(`${n === 1 ? 'Uma pessoa tem' : `${n} pessoas têm`} este cargo: mude-lhes o cargo antes de o apagar.`)
    d.teamRoles = teamRolesOf().filter((r) => r.id !== role.id)
    audit(user.name, 'team_role.delete', `team_role/${role.id}`, role, null)
    return { ok: true }
  }),

  /** O cargo de uma pessoa da equipa e, se for o caso, as permissões ajustadas só para ela. */
  route.put('/admin/users/:id/team-access', ({ user, params, body }) => {
    requireRoles(user, 'PLATFORM_ADMIN')
    const d = getDb()
    const target = find(d.users, params.id, 'Utilizador')
    if (!isTeam(target)) throw badRequest('Só as pessoas da equipa têm cargo.')
    const role = find(teamRolesOf(), String(body?.teamRoleId ?? ''), 'Cargo')
    const custom = body?.perms ? cleanPerms(body.perms) : null
    const perms = custom ?? role.perms
    if (target.id === user.id && perms.team !== 'manage') throw badRequest('Verifique os campos.', { perms: 'Não pode tirar a si próprio a gestão da Equipa.' })
    const before = { teamRoleId: target.teamRoleId, perms: effectivePerms(target) }
    target.teamRoleId = role.id
    target.perms = custom
    target.roles = rolesFromPerms(perms)
    audit(user.name, 'user.team_access', `user/${target.id}`, before, { teamRoleId: role.id, perms, custom: !!custom })
    return target
  }),
]
