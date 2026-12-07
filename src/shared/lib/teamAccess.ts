import type { AccessLevel, AreaKey, Perms, Role, TeamRoleDef } from '@/shared/api/types'

/**
 * As permissões da equipa da Via Media, área a área (como na Austera): para cada menu, não ver, só consultar ou gerir
 * (aprovar, alterar, pagar). Os cargos são conjuntos de permissões; cada pessoa parte de um cargo e pode ter as
 * caixas ajustadas só para ela.
 */
export interface AreaDef {
  key: AreaKey
  to: string
  label: string
  /** O que "Gerir" deixa fazer nesta área. Sem texto: a área é só de consulta. */
  manage: string | null
  /** O acesso da API que a área pede para consultar (vazio: qualquer pessoa da equipa) e, se for outro, para gerir. */
  role: Role | null
  manageRole?: Role
}

export const AREAS: AreaDef[] = [
  { key: 'dashboard', to: '/admin', label: 'Painel', manage: null, role: null },
  { key: 'accounts', to: '/admin/accounts', label: 'Validar contas', manage: 'Aprovar ou recusar contas, IBAN e pedidos de motoristas', role: 'PLATFORM_OPS' },
  {
    key: 'users',
    to: '/admin/users',
    label: 'Utilizadores',
    manage: 'Criar contas, editar dados, enviar alertas e bloquear',
    role: null,
    manageRole: 'PLATFORM_ADMIN',
  },
  { key: 'team', to: '/admin/team', label: 'Equipa', manage: 'Convidar pessoas, mudar cargos e permissões', role: 'PLATFORM_ADMIN' },
  { key: 'documents', to: '/admin/documents', label: 'Documentos', manage: 'Aprovar ou recusar documentos', role: 'PLATFORM_OPS' },
  {
    key: 'vehicles',
    to: '/admin/vehicles',
    label: 'Veículos e modelos',
    manage: 'Incluir modelos e atualizar a lista',
    role: 'PLATFORM_OPS',
    manageRole: 'PLATFORM_ADMIN',
  },
  { key: 'campaigns', to: '/admin/campaigns', label: 'Campanhas', manage: null, role: null },
  {
    key: 'payments',
    to: '/admin/payments',
    label: 'Pagamentos',
    manage: 'Conferir recibos, gerar o XML, dar baixa e anexar comprovativos',
    role: 'PLATFORM_FINANCE',
  },
  { key: 'pricing', to: '/admin/plans', label: 'Planos', manage: 'Criar e mudar os planos, o plano de cada agência e as cobranças', role: 'PLATFORM_FINANCE' },
  { key: 'operation', to: '/admin/operation', label: 'Operação', manage: null, role: 'PLATFORM_OPS' },
  {
    key: 'problems',
    to: '/admin/problems',
    label: 'Problemas',
    manage: 'Decidir desistências, incidentes, alertas e recursos',
    role: null,
    manageRole: 'PLATFORM_OPS',
  },
  { key: 'audit', to: '/admin/audit', label: 'Auditoria', manage: null, role: null },
]

export const AREA = Object.fromEntries(AREAS.map((a) => [a.key, a])) as Record<AreaKey, AreaDef>

export const LEVEL_LABEL: Record<AccessLevel, string> = { none: 'Sem acesso', view: 'Consultar', manage: 'Gerir' }

const all = (level: (a: AreaDef) => AccessLevel): Perms => Object.fromEntries(AREAS.map((a) => [a.key, level(a)])) as Perms
export const noPerms = (): Perms => all(() => 'none')

/** Os três cargos de base, iguais aos níveis que já existiam. Podem ser ajustados, mas não apagados. */
export const BUILT_IN_ROLES: TeamRoleDef[] = [
  {
    id: 'admin',
    name: 'Administração',
    description: 'Tudo: contas, utilizadores, equipa, documentos, pagamentos e decisões.',
    builtIn: true,
    perms: all((a) => (a.manage ? 'manage' : 'view')),
  },
  {
    id: 'ops',
    name: 'Operações',
    description: 'Validação de contas e documentos, operação das campanhas e problemas.',
    builtIn: true,
    perms: {
      ...noPerms(),
      dashboard: 'view',
      accounts: 'manage',
      users: 'view',
      documents: 'manage',
      vehicles: 'view',
      campaigns: 'view',
      operation: 'view',
      problems: 'manage',
      audit: 'view',
    },
  },
  {
    id: 'finance',
    name: 'Financeiro',
    description: 'Recibos, lotes de pagamento, valores a receber e taxas de serviço.',
    builtIn: true,
    perms: { ...noPerms(), dashboard: 'view', users: 'view', campaigns: 'view', payments: 'manage', pricing: 'manage', problems: 'view', audit: 'view' },
  },
]

const ROLE_OF_BUILT_IN: Record<string, Role> = { admin: 'PLATFORM_ADMIN', ops: 'PLATFORM_OPS', finance: 'PLATFORM_FINANCE' }

/** Contas antigas, com os níveis fixos: as permissões são a soma dos cargos de base que tinham. */
export function permsFromRoles(roles: Role[]): Perms {
  const out = noPerms()
  for (const r of BUILT_IN_ROLES) if (roles.includes(ROLE_OF_BUILT_IN[r.id])) for (const a of AREAS) out[a.key] = maxLevel(out[a.key], r.perms[a.key])
  return out
}

const RANK: Record<AccessLevel, number> = { none: 0, view: 1, manage: 2 }
export const maxLevel = (a: AccessLevel, b: AccessLevel): AccessLevel => (RANK[a] >= RANK[b] ? a : b)
export const atLeast = (have: AccessLevel | undefined, need: AccessLevel) => RANK[have ?? 'none'] >= RANK[need]

/** Os acessos da API que as permissões pedem (a API valida por acesso; a área é validada à parte). */
export function rolesFromPerms(p: Perms): Role[] {
  const roles = new Set<Role>()
  for (const a of AREAS) {
    if (p[a.key] === 'none') continue
    if (a.role) roles.add(a.role)
    if (p[a.key] === 'manage' && a.manageRole) roles.add(a.manageRole)
  }
  if (p.team === 'manage') roles.add('PLATFORM_ADMIN')
  // O painel e a auditoria abrem com qualquer acesso.
  if (!roles.size) roles.add('PLATFORM_OPS')
  return [...roles]
}

export const samePerms = (a: Perms, b: Perms) => AREAS.every((x) => a[x.key] === b[x.key])

/** Que área uma alteração (POST/PUT/DELETE) da administração mexe: quem só consulta essa área não pode. */
export function areaOfWrite(path: string, body?: { kind?: string } | null): AreaKey | null {
  const p = path.replace(/^.*\/v1/, '')
  if (/^\/admin\/(accounts|iban-requests|change-requests)\b/.test(p)) return 'accounts'
  if (/^\/admin\/(team-roles\b|users\/[^/]+\/team-access)/.test(p)) return 'team'
  if (/^\/admin\/account-invites$/.test(p)) return body?.kind === 'TEAM' ? 'team' : 'users'
  if (/^\/admin\/(plans|plan-charges)\b/.test(p) || /^\/admin\/organizations\/[^/]+\/plan$/.test(p)) return 'pricing'
  if (/^\/admin\/(users|organizations|account-invites)\b/.test(p)) return 'users'
  if (/^\/admin\/documents\b/.test(p)) return 'documents'
  if (/^\/admin\/vehicle-(catalog|requests)\b/.test(p)) return 'vehicles'
  if (/^\/admin\/pricing-rules\b/.test(p)) return 'pricing'
  if (/^\/(finance\/|payout-requests\/[^/]+\/validate)/.test(p)) return 'payments'
  if (/^\/(admin\/withdrawals|admin\/account-alerts|admin\/alert-templates|incidents\/[^/]+\/resolve)/.test(p)) return 'problems'
  return null
}

/** A área de um endereço do painel (o menu mais específico). */
export function areaOfPath(path: string): AreaDef | undefined {
  const clean = path.split('?')[0]
  return AREAS.filter((a) => clean === a.to || (a.to !== '/admin' && clean.startsWith(`${a.to}/`))).sort((a, b) => b.to.length - a.to.length)[0]
}
