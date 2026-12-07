import type {
  PlanCharge,
  ServicePlan,
  SignupTrack,
  AccountAlert,
  TeamRoleDef,
  PaymentIssue,
  AccountInvite,
  AuditEntry,
  Campaign,
  CatalogExtra,
  CampaignVehicle,
  ChangeRequest,
  PendingConversion,
  FleetInvite,
  FleetLink,
  CampaignInvite,
  Incident,
  InventoryRow,
  Invitation,
  Job,
  Notification,
  Offer,
  Organization,
  PaymentBatch,
  PayoutRequest,
  Photo,
  PlatformDocument,
  PricingRules,
  Receivable,
  User,
  Vehicle,
  VehicleRequest,
  Withdrawal,
} from '@/shared/api/types'
import { setCatalogExtra } from '@/shared/lib/vehicleCatalog'
import { entryHash, GENESIS } from './domain/audit'

/** Linha interna de campaign_vehicle: agregados de GPS que o cliente nunca recebe em bruto. */
export interface CvRow extends CampaignVehicle {
  dailyKm: Record<string, number>
  cityKm: Record<string, number>
  lastPos: { lat: number; lng: number; at: string } | null
  trackedUntil: string | null
}

export interface DomainEvent {
  id: string
  at: string
  campaignId: string | null
  type: string
  message: string
}

export interface TrackingRow {
  consent: boolean
  lastPoint: { lat: number; lng: number; recordedAt: string } | null
  acceptedPoints: number
  rejectedPoints: number
  rejectedReasons: Record<string, number>
  lastBatchAt: string | null
}

export interface ReputationEvent {
  id: string
  orgId: string
  at: string
  delta: number
  reason: string
}

export interface Db {
  schema: number
  clockOffsetMs: number
  orgs: Organization[]
  users: User[]
  vehicles: Vehicle[]
  documents: PlatformDocument[]
  invitations: Invitation[]
  accountInvites: AccountInvite[]
  campaigns: Campaign[]
  offers: Offer[]
  cvs: CvRow[]
  photos: Photo[]
  incidents: Incident[]
  withdrawals: Withdrawal[]
  payouts: PayoutRequest[]
  batches: PaymentBatch[]
  receivables: Receivable[]
  changeRequests: ChangeRequest[]
  /** Motoristas com carro próprio que passam a independentes quando a campanha em curso terminar. */
  pendingConversions: PendingConversion[]
  fleetInvites: FleetInvite[]
  fleetLinks: FleetLink[]
  campaignInvites: CampaignInvite[]
  audit: AuditEntry[]
  notifications: (Notification & { userId: string })[]
  events: DomainEvent[]
  reputation: ReputationEvent[]
  pricing: PricingRules
  inventoryBase: InventoryRow[]
  nonces: Record<string, { expiresAt: string; used: boolean; userId: string }>
  idempotency: Record<string, { status: number; body: unknown; expiresAt: string }>
  jobs: Job[]
  tracking: Record<string, TrackingRow>
  revokedSessions: string[]
  /** Marcas e modelos fora da lista da Uber, pedidos por frotas e motoristas. */
  vehicleRequests: VehicleRequest[]
  catalogExtra: CatalogExtra[]
  /** Quando a Via Media atualizou a cópia da lista pela última vez, e quando lembrou a equipa de a atualizar. */
  catalogUpdatedAt: string
  catalogReminderAt: string | null
  /** Repasses da frota aos motoristas com carro próprio já marcados como pagos: chave → data. */
  driverPaymentsPaid: Record<string, string>
  /** Problemas reportados pelos motoristas num repasse já pago, pela chave do repasse. */
  repasseIssues?: Record<string, PaymentIssue>
  /** Valor do repasse que a frota indicou numa campanha, para todos os motoristas com carro próprio: frota:campanha → €. */
  driverPayoutRates: Record<string, number>
  /** O valor com que cada repasse foi pago: mudar depois o valor da campanha já não o altera. */
  driverPaymentAmounts?: Record<string, number>
  /** Avisos de pagamento já enviados (campanha, conta, prestação e momento). */
  paymentAlerts: string[]
  /** Alertas de suspensão e bloqueios enviados às pessoas (e os recursos delas). */
  accountAlerts?: AccountAlert[]
  /** Cargos da equipa da Via Media (os de base e os criados pela administração). */
  teamRoles?: TeamRoleDef[]
  /** Registos começados na página de cadastro (para o funil do painel). */
  signupTracks?: SignupTrack[]
  /** Os textos dos alertas e bloqueios, se a administração os mudou (sem eles, valem os de base). */
  alertTemplates?: Record<'WARNING' | 'BLOCK', string>
  /** Planos das empresas de publicidade e as cobranças geradas quando as campanhas ativam. */
  servicePlans?: ServicePlan[]
  planCharges?: PlanCharge[]
}

const KEY = 'vm-mock-db-v8'
export const SESSION_KEY = 'vm-mock-session'
export const SCHEMA = 18

let db: Db | null = null

export function getDb(): Db {
  if (!db) throw new Error('Mock DB não inicializada')
  return db
}

export function setDb(next: Db) {
  db = next
  // Os modelos incluídos pela administração passam a valer para as categorias automáticas.
  setCatalogExtra(next.catalogExtra ?? [])
  persist()
}

/**
 * O Black deixou de ser uma categoria das campanhas (reunião de 24/11): passa a Premium nos carros, campanhas e
 * restantes registos guardados. Só a lista de modelos (que segue a Uber) continua a ter Black.
 */
function blackToPremium(d: Db): Db {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) {
      const out = v.map(walk)
      return out.includes('BLACK') ? [...new Set(out.map((x) => (x === 'BLACK' ? 'PREMIUM' : x)))] : out
    }
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>
      for (const k of Object.keys(o)) {
        if (k === 'catalogExtra') continue
        if (k === 'basePerMonth' && o[k] && typeof o[k] === 'object') delete (o[k] as Record<string, unknown>).BLACK
        if (k === 'category' && o[k] === 'BLACK') o[k] = 'PREMIUM'
        else o[k] = walk(o[k])
      }
    }
    return v
  }
  return walk(d) as Db
}

export function loadDb(): Db | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Db
    return parsed.schema === SCHEMA ? (raw.includes('"BLACK"') ? blackToPremium(parsed) : parsed) : null
  } catch {
    return null
  }
}

// --- sessão por separador ------------------------------------------------------------------------

/**
 * A sessão é de cada separador (sessionStorage): dá para ter dois perfis abertos ao mesmo tempo, um em cada
 * separador. Um separador novo começa no último perfil usado (guardado no localStorage).
 */
export function getSession(): string | null {
  try {
    const own = sessionStorage.getItem(SESSION_KEY)
    // Vazio: este separador terminou a sessão; não volta a entrar sozinho.
    if (own !== null) return own || null
    const last = localStorage.getItem(SESSION_KEY)
    if (last) sessionStorage.setItem(SESSION_KEY, last)
    return last
  } catch {
    return null
  }
}

export function setSession(userId: string | null) {
  try {
    sessionStorage.setItem(SESSION_KEY, userId ?? '')
    if (userId) localStorage.setItem(SESSION_KEY, userId)
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    /* ignorado */
  }
}

// --- dados partilhados entre separadores --------------------------------------------------------

/**
 * Os dados da demonstração ficam no localStorage, partilhados por todos os separadores:
 *  - cada gravação leva uma marca de versão (REV_KEY); antes de cada pedido, o separador vê se outro gravou
 *    entretanto e, se sim, carrega essa versão. Assim nenhum separador trabalha com dados velhos;
 *  - só as ações (pagar, confirmar, aprovar…) avisam os outros separadores (CHANGED_KEY), que atualizam o ecrã.
 *    As consultas também gravam (o GPS simulado mexe os carros a cada pedido), mas não avisam ninguém: senão os
 *    separadores ficavam a atualizar-se uns aos outros sem parar.
 */
const REV_KEY = 'vm-mock-db-rev'
const CHANGED_KEY = 'vm-mock-db-changed'
let saveTimer: ReturnType<typeof setTimeout> | null = null
let lastSaved: string | null = null
/** A versão que este separador tem em memória. */
let myRev: string | null = null

function readRev(): string | null {
  try {
    return localStorage.getItem(REV_KEY)
  } catch {
    return null
  }
}

/** Antes de cada pedido: se outro separador gravou depois de nós, passa a valer a versão dele. */
export function syncFromOtherTabs() {
  const rev = readRev()
  if (rev === null || rev === myRev) return
  const loaded = loadDb()
  if (!loaded) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  db = loaded
  myRev = rev
  lastSaved = null
  setCatalogExtra(loaded.catalogExtra ?? [])
}

function save(action: boolean) {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  try {
    // Uma consulta deste separador não se sobrepõe ao que outro gravou entretanto: fica a versão dele.
    if (!action) {
      const rev = readRev()
      if (rev !== null && myRev !== null && rev !== myRev) return syncFromOtherTabs()
    }
    const raw = JSON.stringify(db)
    if (raw === lastSaved) return
    const next = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    localStorage.setItem(KEY, raw)
    localStorage.setItem(REV_KEY, next)
    lastSaved = raw
    myRev = next
    // Só as ações avisam os outros separadores para atualizarem o ecrã.
    if (action) localStorage.setItem(CHANGED_KEY, next)
  } catch {
    // Sem espaço ou armazenamento bloqueado: a demonstração continua só em memória.
  }
}

/** Depois de uma consulta: grava pouco depois, juntando várias seguidas. */
export function persist() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => save(false), 150)
}

/** Depois de uma ação: grava já e avisa os outros separadores. */
export function persistNow() {
  save(true)
}

/** Evento que a página ouve para atualizar o ecrã quando outro separador fez uma ação. */
export const DB_CHANGED_EVENT = 'vm-mock-db-changed'

export function watchOtherTabs() {
  myRev = readRev()
  window.addEventListener('storage', (e) => {
    if (e.key === CHANGED_KEY && e.newValue) window.dispatchEvent(new Event(DB_CHANGED_EVENT))
  })
  // Ao trocar de separador, grava o que estiver pendente.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && saveTimer) save(false)
  })
  window.addEventListener('pagehide', () => {
    if (saveTimer) save(false)
  })
}

export function clearDb() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignorado */
  }
}

// --- relógio simulado ---------------------------------------------------------------------------

/**
 * Voltar atrás no relógio: antes de cada avanço guarda-se uma cópia dos dados (as últimas 5). Voltar repõe a
 * cópia, porque os agendamentos que correram (convites, fecho de inscrições…) não se desfazem só com a hora.
 */
const UNDO_KEY = 'vm-mock-clock-undo'
const UNDO_MAX = 5
let undo: string[] | null = null

function undoList(): string[] {
  if (!undo) {
    try {
      undo = JSON.parse(sessionStorage.getItem(UNDO_KEY) ?? '[]') as string[]
    } catch {
      undo = []
    }
  }
  return undo
}

function saveUndo() {
  try {
    sessionStorage.setItem(UNDO_KEY, JSON.stringify(undoList()))
  } catch {
    // Sem espaço: as cópias ficam só em memória até recarregar a página.
    try {
      sessionStorage.removeItem(UNDO_KEY)
    } catch {
      /* ignorado */
    }
  }
}

export function pushClockUndo() {
  undo = [...undoList(), JSON.stringify(getDb())].slice(-UNDO_MAX)
  saveUndo()
}

/** A cópia de antes do último avanço, ou null se não houver nenhuma (ou for de uma versão antiga dos dados). */
export function popClockUndo(): Db | null {
  const list = undoList()
  while (list.length) {
    const raw = list.pop()!
    saveUndo()
    try {
      const parsed = JSON.parse(raw) as Db
      if (parsed.schema === SCHEMA) return raw.includes('"BLACK"') ? blackToPremium(parsed) : parsed
    } catch {
      /* cópia estragada: tenta a anterior */
    }
  }
  return null
}

export const clockUndoCount = () => undoList().length

export function clearClockUndo() {
  undo = []
  saveUndo()
}

export function nowMs(): number {
  return Date.now() + (db?.clockOffsetMs ?? 0)
}
export function nowIso(): string {
  return new Date(nowMs()).toISOString()
}

// --- identificadores: UUID v7 (ordenáveis por tempo, não enumeráveis) ----------------------------

export function uuidv7(at = Date.now()): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  let ts = at
  for (let i = 5; i >= 0; i--) {
    bytes[i] = ts & 0xff
    ts = Math.floor(ts / 256)
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const h = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
export const newId = () => uuidv7(nowMs())

// --- auditoria, eventos, notificações -----------------------------------------------------------

let auditQueue: Promise<void> = Promise.resolve()

/** Insere uma linha no audit_log encadeada pelo hash da anterior (sequencial, mesmo com pedidos concorrentes). */
export function audit(actor: string, action: string, resource: string, before: unknown, after: unknown, at = nowIso()) {
  const d = getDb()
  auditQueue = auditQueue.then(async () => {
    const prev = d.audit[d.audit.length - 1]
    const body = {
      id: newId(),
      seq: (prev?.seq ?? 0) + 1,
      at,
      actor,
      action,
      resource,
      before: before ?? null,
      after: after ?? null,
      ip: '10.0.0.' + ((actor.length * 7) % 200),
      traceId: crypto.getRandomValues(new Uint32Array(2)).join('').slice(0, 16),
      prevHash: prev?.hash ?? GENESIS,
    }
    d.audit.push({ ...body, hash: await entryHash(body) })
    persist()
  })
  return auditQueue
}

export function flushAudit() {
  return auditQueue
}

export function emit(campaignId: string | null, type: string, message: string, at = nowIso()) {
  getDb().events.push({ id: newId(), at, campaignId, type, message })
}

export function notify(userIds: string[], title: string, body: string, link: string | null = null, at = nowIso()) {
  const d = getDb()
  for (const userId of new Set(userIds)) d.notifications.push({ id: newId(), userId, at, title, body, link, read: false })
}

export function usersOfOrg(orgId: string, roles?: string[]): string[] {
  return getDb()
    .users.filter((u) => u.orgId === orgId && (!roles || u.roles.some((r) => roles.includes(r))))
    .map((u) => u.id)
}

/** Empresa de publicidade e marca recebem os mesmos avisos da campanha, cada uma com o link da sua área. */
export function notifyCampaignOwners(c: Campaign, title: string, body: string, path = '', at = nowIso()) {
  notify(usersOfOrg(c.agencyOrgId), title, body, `/agency/campaigns/${c.id}${path}`, at)
  if (c.advertiserOrgId) notify(usersOfOrg(c.advertiserOrgId), title, body, `/brand/campaigns/${c.id}${path}`, at)
}

export function platformUsers(role: 'PLATFORM_ADMIN' | 'PLATFORM_OPS' | 'PLATFORM_FINANCE'): string[] {
  return getDb()
    .users.filter((u) => u.roles.includes(role))
    .map((u) => u.id)
}

export function toCampaignVehicle(row: CvRow): CampaignVehicle {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { dailyKm, cityKm, lastPos, trackedUntil, ...cv } = row
  const damagePolicy = getDb().campaigns.find((c) => c.id === row.campaignId)?.damagePolicy
  return { ...cv, damagePolicy, kmTotal: Math.round(Object.values(dailyKm).reduce((s, k) => s + k, 0)) }
}

export function org(id: string): Organization {
  const o = getDb().orgs.find((x) => x.id === id)
  if (!o) throw new Error('organização desconhecida ' + id)
  return o
}
