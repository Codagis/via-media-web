import type {
  AccountDocumentKind,
  PlanFeature,
  AccountInviteKind,
  ApplicationType,
  CampaignStatus,
  CampaignVehicleStatus,
  Category,
  DamagePolicy,
  InstallDefaults,
  DocumentKind,
  DocumentStatus,
  IncidentType,
  OfferStatus,
  OrgType,
  PaymentPlan,
  AccountApproval,
  CampaignZone,
  PayoutStatus,
  PhotoAngle,
  ReceivableStatus,
  Role,
  VinylSize,
  CampaignAudience,
} from '@/shared/api/types'

import { maskIban } from './fields'

const TZ = 'Europe/Lisbon'

export const money = (n: number | null | undefined, digits = 2) =>
  n === null || n === undefined
    ? '—'
    : new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n)

export const num = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined ? '—' : new Intl.NumberFormat('pt-PT', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)

export const date = (iso: string | null | undefined) => {
  if (!iso) return '—'
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso)
  return new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', year: 'numeric', timeZone: TZ }).format(d)
}

export const shortDate = (iso: string | null | undefined) => {
  if (!iso) return '—'
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso)
  return new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', timeZone: TZ }).format(d)
}

export const dateTime = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso)) : '—'

export const time = (iso: string) => new Intl.DateTimeFormat('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso))

/** "há 3 h", "daqui a 2 dias" — relativo ao relógio (simulado ou real). */
export function relative(iso: string | null | undefined, nowMs: number) {
  if (!iso) return '—'
  const diff = Date.parse(iso) - nowMs
  const abs = Math.abs(diff)
  const rtf = new Intl.RelativeTimeFormat('pt-PT', { numeric: 'auto' })
  if (abs < 60_000) return 'agora'
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), 'minute')
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), 'hour')
  return rtf.format(Math.round(diff / 86_400_000), 'day')
}

export const slotIso = (s: { date: string; time: string }) => `${s.date}T${s.time || '09:00'}:00.000Z`

export type Tone = 'neutral' | 'blue' | 'teal' | 'green' | 'amber' | 'red' | 'navy'

export const CATEGORY: Record<Category, { label: string; hint: string }> = {
  STANDARD: { label: 'Standard', hint: 'Restantes categorias; mínimo elegível para Uber Green ou UberX' },
  GREEN: { label: 'Green', hint: '100% elétricos, independentemente da categoria' },
  PLUS: { label: 'Plus', hint: 'XL e monovolumes, maior capacidade e dimensão' },
  PREMIUM: { label: 'Premium', hint: 'Uber Comfort ou Black: carros até 8 anos' },
}

export const CATEGORIES = Object.keys(CATEGORY) as Category[]

export const categoryNames = (list: Category[]) => list.map((c) => CATEGORY[c].label).join(', ')

export const CAMPAIGN_STATUS: Record<CampaignStatus, [string, Tone]> = {
  DRAFT: ['Rascunho', 'neutral'],
  PUBLISHED: ['Publicada', 'blue'],
  OPEN: ['Aberta', 'blue'],
  FILLED: ['Vagas preenchidas', 'teal'],
  INSTALLING: ['Em instalação', 'amber'],
  ACTIVE: ['Ativa', 'green'],
  REMOVING: ['Em remoção', 'amber'],
  COMPLETED: ['Concluída', 'navy'],
  CANCELLED: ['Cancelada', 'red'],
}

export const CV_STATUS: Record<CampaignVehicleStatus, [string, Tone]> = {
  RESERVED: ['Reservado', 'blue'],
  AWAITING_CONFIRMATION: ['Aguarda confirmação (72h)', 'amber'],
  CONFIRMED: ['Confirmado', 'teal'],
  FINAL_CONFIRMED: ['Lembrete enviado', 'teal'],
  INSTALLED: ['Vinil instalado', 'green'],
  ACTIVE: ['Em campanha', 'green'],
  REMOVED: ['Removido', 'navy'],
  COMPLETED: ['Concluído', 'navy'],
  RELEASED: ['Vaga liberada', 'red'],
  NO_SHOW: ['Não compareceu', 'red'],
  REJECTED_DAMAGE: ['Não instalado: dano', 'red'],
  INCIDENT: ['Incidente', 'red'],
}

export const DOC_STATUS: Record<DocumentStatus, [string, Tone]> = {
  UPLOADED: ['Enviado', 'neutral'],
  VERIFYING: ['Em verificação', 'blue'],
  APPROVED: ['Aprovado', 'green'],
  REJECTED: ['Recusado', 'red'],
  MANUAL_REVIEW: ['Aguarda revisão', 'amber'],
}

export const DOC_KIND: Record<DocumentKind, string> = {
  CERTIFICADO_MATRICULA: 'Certificado de matrícula',
  CARTAO_CIDADAO: 'Cartão de cidadão',
  CERTIDAO_PERMANENTE: 'Certidão permanente',
  ID_GERENTE: 'Identificação do gerente',
}

/** Os mesmos documentos com os nomes que a API lhes dá (`GET /documents`). */
export const ACCOUNT_DOC_KIND: Record<AccountDocumentKind, string> = {
  VEHICLE_REGISTRATION: DOC_KIND.CERTIFICADO_MATRICULA,
  CITIZEN_CARD: DOC_KIND.CARTAO_CIDADAO,
  COMPANY_CERTIFICATE: DOC_KIND.CERTIDAO_PERMANENTE,
  MANAGER_ID: DOC_KIND.ID_GERENTE,
}

export const ACCOUNT_APPROVAL: Record<AccountApproval, [string, Tone]> = {
  PENDING: ['Aguarda validação', 'amber'],
  APPROVED: ['Validada', 'green'],
  REJECTED: ['Recusada', 'red'],
}

export const DAMAGE_POLICY: Record<DamagePolicy, { label: string; rule: string }> = {
  DO_NOT_APPLY: {
    label: 'Não aplicar em áreas com dano',
    rule: 'Se a área de aplicação tiver amolgadelas, riscos ou outros danos visíveis, o vinil não é aplicado.',
  },
  INSTALLER_DECIDES: {
    label: 'O instalador avalia cada caso',
    rule: 'Se a área de aplicação tiver amolgadelas, riscos ou outros danos visíveis, a empresa responsável pela instalação decide se aplica o vinil, com registo fotográfico do dano.',
  },
}

export const DEFAULT_INSTALL_DEFAULTS: InstallDefaults = { doesRemoval: true, removalConditions: '', claimDays: 7, damagePolicy: 'DO_NOT_APPLY' }

/**
 * Regra da confirmação, igual em todas as campanhas: 72 h antes da instalação, todos confirmam; quem não confirmar
 * até 48 h antes perde a vaga, que volta à lista; 24 h antes as inscrições fecham e chega o lembrete do local e da hora.
 */
export const CONFIRM_RULE = {
  askHours: 72,
  releaseHours: 48,
  closeHours: 24,
  text: '72 h antes da instalação, cada participante confirma. Quem não confirmar até 48 h antes perde a vaga, que volta à lista dos participantes. 24 h antes as inscrições fecham e chega o lembrete do local, da data e da hora.',
} as const

export const AUDIENCE: Record<CampaignAudience, { label: string; short: string }> = {
  ALL: { label: 'Frotas e motoristas independentes', short: 'Frotas e independentes' },
  FLEETS: { label: 'Só frotas', short: 'Só frotas' },
  INDEPENDENTS: { label: 'Só motoristas independentes', short: 'Só independentes' },
}

/** A marca pode querer só frotas, ou só independentes: quem fica de fora não vê nem recebe a campanha. */
export const audienceAllows = (c: { audience?: CampaignAudience }, orgType: string) =>
  (c.audience ?? 'ALL') === 'ALL' || (c.audience === 'FLEETS' ? orgType === 'FLEET' : orgType === 'INDEPENDENT')

/** A campanha aceita novos participantes: está aberta e as inscrições ainda não fecharam (24 h antes da instalação). */
export const acceptsParticipants = (c: { status: string; enrollmentClosed?: boolean }) => c.status === 'OPEN' && !c.enrollmentClosed

export const OFFER_STATUS: Record<OfferStatus, [string, Tone]> = {
  PLEDGED: ['Disponibilidade indicada', 'blue'],
  ACCEPTED: ['Termos aceites', 'teal'],
  VEHICLES_ASSIGNED: ['Matrículas indicadas', 'green'],
  EXPIRED: ['Expirada', 'neutral'],
  WITHDRAWN: ['Retirada', 'red'],
}

export const PAYOUT_STATUS: Record<PayoutStatus, [string, Tone]> = {
  REQUESTED: ['Pedido', 'neutral'],
  AWAITING_INVOICE: ['Aguarda recibo', 'amber'],
  INVOICE_UPLOADED: ['Recibo a conferir', 'blue'],
  INVOICE_VALID: ['Recibo aceite', 'teal'],
  APPROVED: ['Pronto para pagar', 'green'],
  PAID: ['Pago', 'navy'],
  REJECTED: ['Recusado', 'red'],
  FAILED: ['Falhou', 'red'],
}

export const PAYMENT_ISSUE: Record<import('@/shared/api/types').PaymentIssueReason, string> = {
  NOT_RECEIVED: 'Não recebi',
  WRONG_AMOUNT: 'Valor diferente do combinado',
  OTHER: 'Outro problema',
  RECEIPT_REJECTED: 'Recibo recusado',
}

export const RECEIVABLE_STATUS: Record<ReceivableStatus, [string, Tone]> = {
  PENDING: ['Pendente', 'amber'],
  PAID: ['Pago', 'green'],
  OVERDUE: ['Em atraso', 'red'],
}

export const APPLICATION: Record<ApplicationType, string> = {
  PORTAS_DIANTEIRAS: 'Portas laterais dianteiras',
  PORTAS_TRASEIRAS: 'Portas laterais traseiras',
  GUARDA_LAMAS_DIANTEIROS: 'Guarda-lamas dianteiros',
  TEJADILHO: 'Tejadilho',
  PARA_BRISAS: 'Parte superior do para-brisas',
  VIDRO_TRASEIRO: 'Parte superior e inferior do vidro traseiro',
  INTERIOR: 'Interior do veículo',
  INTEGRAL: 'Integral (já não permitido)',
}

/** Os locais que se podem escolher numa campanha nova (vários de uma vez). */
export const APPLICATION_OPTIONS: ApplicationType[] = [
  'PORTAS_DIANTEIRAS',
  'PORTAS_TRASEIRAS',
  'GUARDA_LAMAS_DIANTEIROS',
  'TEJADILHO',
  'PARA_BRISAS',
  'VIDRO_TRASEIRO',
  'INTERIOR',
]

/** Há vinil por fora (algum local que não seja o interior)? */
export const hasExterior = (types: ApplicationType[]) => types.some((t) => t !== 'INTERIOR')

/** O que pode ir no interior do veículo (os tablets entram aqui). */
export const INTERIOR_ITEMS = [
  'Tablets nos encostos de cabeça',
  'QR Codes, NFC e Wi-Fi',
  'Autocolantes no interior',
  'Capas de bancos e tapetes',
  'Expositores e suportes',
  'Folhetos, vouchers e cupões',
  'Amostras de produtos',
]

/** Os locais da aplicação por extenso; no interior, com o que vai lá dentro. */
export const applicationText = (c: { applicationTypes: ApplicationType[]; interiorItems?: string[] }) => {
  const outside = c.applicationTypes.filter((t) => t !== 'INTERIOR').map((t) => APPLICATION[t])
  const inside = c.applicationTypes.includes('INTERIOR')
    ? [c.interiorItems?.length ? `${APPLICATION.INTERIOR} (${c.interiorItems.join('; ')})` : APPLICATION.INTERIOR]
    : []
  return [...outside, ...inside].join(', ') || '—'
}

/** O instalador fotografa só os locais da aplicação marcados na campanha, antes e depois. */
const ANGLES_OF: Record<ApplicationType, PhotoAngle[]> = {
  PORTAS_DIANTEIRAS: ['LATERAL_ESQ', 'LATERAL_DIR'],
  PORTAS_TRASEIRAS: ['LATERAL_ESQ', 'LATERAL_DIR'],
  GUARDA_LAMAS_DIANTEIROS: ['LATERAL_ESQ', 'LATERAL_DIR'],
  TEJADILHO: ['FRENTE', 'TRASEIRA'],
  PARA_BRISAS: ['FRENTE'],
  VIDRO_TRASEIRO: ['TRASEIRA'],
  INTERIOR: ['DETALHE'],
  INTEGRAL: ['FRENTE', 'TRASEIRA', 'LATERAL_ESQ', 'LATERAL_DIR'],
}
const ANGLE_ORDER: PhotoAngle[] = ['FRENTE', 'TRASEIRA', 'LATERAL_ESQ', 'LATERAL_DIR', 'DETALHE']

/** As fotografias pedidas para os locais escolhidos, sem repetir. */
export const applicationAngles = (types: ApplicationType[]): PhotoAngle[] => ANGLE_ORDER.filter((a) => types.some((t) => ANGLES_OF[t]?.includes(a)))

export const VINYL_SIZE: Record<VinylSize, string> = { S: 'Pequeno', M: 'Médio', L: 'Grande' }

export const NATIONAL_ZONE = 'Todo o país'

export const zoneLabel = (z: Pick<CampaignZone, 'district' | 'municipality'>) => z.municipality ?? z.district

/** Locais da campanha com os carros pedidos em cada um. */
export const zonesText = (zones: CampaignZone[]) =>
  zones.map((z) => `${zoneLabel(z)}${z.excluded?.length ? ` sem ${z.excluded.join(', ')}` : ''} (${z.vehicles})`).join(', ')

export const INCIDENT_TYPE: Record<IncidentType, string> = {
  ACIDENTE: 'Acidente',
  DANO_VINIL: 'Dano no vinil',
  SUBSTITUICAO: 'Substituição de veículo',
  IMOBILIZACAO: 'Imobilização',
  AVARIA: 'Avaria',
  OUTRO: 'Outra situação',
}

export const ROLE: Record<Role, string> = {
  FLEET_MANAGER: 'Gestor de frota',
  FLEET_DRIVER: 'Motorista de frota',
  INDEPENDENT_DRIVER: 'Motorista independente',
  INSTALLER: 'Instalador',
  AGENCY_ADMIN: 'Agência',
  AGENCY_USER: 'Agência',
  ADVERTISER_USER: 'Marca / anunciante',
  PLATFORM_ADMIN: 'Administração',
  PLATFORM_OPS: 'Operações',
  PLATFORM_FINANCE: 'Financeiro',
}

export const ORG_TYPE: Record<OrgType, string> = {
  FLEET: 'Frota',
  INDEPENDENT: 'Trabalhador independente',
  AGENCY: 'Empresa de publicidade',
  ADVERTISER: 'Marca / anunciante',
  INSTALLER_COMPANY: 'Empresa de instalação',
  PLATFORM: 'Via Media',
}

export const ACCOUNT_KIND: Record<AccountInviteKind, string> = {
  TEAM: 'Equipa da Via Media',
  AGENCY: 'Empresa de publicidade',
  DIRECT_BRAND: 'Marca com contrato direto',
  FLEET: 'Frota',
  INSTALLER: 'Empresa de instalação',
}

/** O que cada acesso da equipa abre na administração. */
export const TEAM_ACCESS: [Role, string][] = [
  ['PLATFORM_ADMIN', 'Valida contas, IBAN e documentos, gere os utilizadores e decide os casos.'],
  ['PLATFORM_OPS', 'Documentos, operação das campanhas e incidentes.'],
  ['PLATFORM_FINANCE', 'Recibos, lotes de pagamento, valores a receber e taxas de serviço.'],
]

export { DISTRICTS, MUNICIPALITIES } from './portugal'

/** IBAN para leitura, como na Austera: PT50 0035 0000 00000000000 00. */
export function formatIban(iban: string | null | undefined) {
  if (!iban) return '—'
  return maskIban(iban)
}

/** Valor por carro e por mês, sem IVA. */
export function monthlyAmount(c: { monthlyAmount?: number; amountPerVehicle: number; startsOn: string; endsOn: string }) {
  if (c.monthlyAmount) return c.monthlyAmount
  const days = Math.max(1, Math.round((Date.parse(c.endsOn) - Date.parse(c.startsOn)) / 86_400_000) + 1)
  return c.amountPerVehicle / Math.max(1, Math.round(days / 30))
}

/** "70,00 € + IVA (86,10 €)": o valor sem IVA e o total que a pessoa recebe. */
export const plusVat = (net: number, vat = true) => (vat ? `${money(net)} + IVA (${money(Math.round(net * 123) / 100)})` : `${money(net)} (isento de IVA)`)

export const paymentPlanText = (p: PaymentPlan) =>
  p.kind === 'SINGLE'
    ? `Pagamento único a ${date(p.date)}`
    : `Pagamento mensal, no dia ${p.day} de cada mês${p.day > 28 ? ' (ou no último dia, nos meses mais curtos)' : ''}`

export const campaignName = (c: { advertiserName: string; title: string }) => `${c.advertiserName.split(',')[0]} — ${c.title}`

/** As funções que um plano pode ligar (reunião de 27/11). Lançar campanhas está sempre incluído. */
export const PLAN_FEATURE: Record<PlanFeature, { label: string; hint: string }> = {
  CAMPAIGNS: { label: 'Lançar campanhas', hint: 'Criar, publicar e acompanhar campanhas. Incluído em todos os planos.' },
  KM_TRACKING: { label: 'Rastreio por quilometragem', hint: 'Os km de cada carro e o mapa da campanha, para mostrar à marca.' },
  MUNICIPAL_LICENSES: { label: 'Gestão das licenças camarárias de publicidade', hint: 'Pedir e guardar as licenças de publicidade de cada câmara.' },
  BATCH_PAYMENTS: { label: 'Pagamentos em lote por conta própria', hint: 'Gerar o ficheiro XML do banco para pagar vários participantes de uma vez.' },
  VIA_MEDIA_PAYMENTS: { label: 'Gestão dos pagamentos pela Via Media', hint: 'A Via Media recebe o valor dos participantes e paga-lhes.' },
  CATEGORIES: { label: 'Categorias', hint: 'Escolher Green, Plus e Premium. Sem esta função, as campanhas são só Standard.' },
  INSTALLERS: { label: 'Gestão de instaladores', hint: 'Cadastrar instaladores e ver as fotografias de cada instalação.' },
  NO_SHOW: { label: 'Funções no-show', hint: 'Confirmação 72h antes, vaga liberada sem resposta e lembrete 24h antes.' },
}

export const PLAN_FEATURES = Object.keys(PLAN_FEATURE) as PlanFeature[]
