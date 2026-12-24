import { API_MODE, ApiError, MAX_PAGE_SIZE, api, download, pagedPath } from './client'
import type {
  AccountDocument,
  Company,
  CompanyIbanRequest,
  AgencyInstaller,
  InstallerInput,
  InstallerInvite,
  InstallerRegistration,
  UploadSlot,
  UploadedFile,
  MyPlan,
  PlanCharge,
  ServicePlan,
  ServicePlanInput,
  Perms,
  TeamRoleDef,
  PaymentProof,
  AccountAlert,
  AccountApproval,
  AccountStatus,
  AccountAlertInput,
  AdminVehicleRow,
  BlockedAccountInfo,
  CatalogExtra,
  PasswordLoginResult,
  BecomeIndependentInput,
  DriverLookup,
  CampaignInvite,
  FleetInvite,
  CampaignDriverPayouts,
  RepasseCampaign,
  PaymentCampaign,
  IssueKind,
  PaymentIssueReason,
  PaymentIssueDetail,
  PaymentIssueQuery,
  PaymentIssueRow,
  Role,
  AccountActivationInput,
  AccountInvite,
  AccountInviteInput,
  AccountReview,
  BrandPayment,
  DriverPayment,
  FleetDriverSignup,
  InvitationAcceptResult,
  ServicePackage,
  VehicleCatalogInfo,
  BodyTypeOption,
  CatalogBrand,
  DocumentSubmission,
  IndependentSignupInput,
  IndependentSignupResult,
  SubmittedDocument,
  VehicleRequest,
  CampaignFinanceRow,
  ChangeRequest,
  Client,
  ClientInput,
  ClientQuery,
  CompanyDataInput,
  SignupInput,
  CompanySignupInput,
  CompanySignupResult,
  SignupType,
  DriverProfile,
  WhiteLabel,
  AgencyOverview,
  AgencyPayments,
  InstallDefaults,
  InventoryKmRow,
  AdminOverview,
  AuditEntry,
  Campaign,
  CampaignSummary,
  CampaignDashboard,
  CampaignDetail,
  CampaignInput,
  CampaignReport,
  CampaignVehicle,
  CaptureNonce,
  CapturePackage,
  ClockState,
  FleetRepasse,
  CurrentUser,
  ContactInput,
  MfaStatus,
  NotificationPreference,
  NotificationPreferencesInput,
  OrgType,
  UserStatus,
  Incident,
  IncidentType,
  InstallerJob,
  InventoryRow,
  Invitation,
  Job,
  NotificationInbox,
  NotificationQuery,
  Offer,
  Organization,
  PaymentBatch,
  PayoutEligibility,
  PayoutRequest,
  Persona,
  Photo,
  PlatformDocument,
  PricingQuote,
  PricingQuoteInput,
  PricingRules,
  Receivable,
  TrackingStatus,
  User,
  Vehicle,
  VehicleInput,
  VehiclePosition,
  Withdrawal,
  GpsPoint,
} from './types'

/** Dados do motorista de frota escritos pelo gestor. */
export interface DriverInput {
  /** A chave: se já houver conta com este NIF, a pessoa recebe um convite em vez de um cadastro novo. */
  nif: string
  name: string
  email: string
  phone: string
  vehicleId: string | null
  ownCar: boolean
  /** A senha com que o motorista entra na app: a frota define-a no cadastro e pode trocá-la depois. */
  password?: string
}

/** O que o motorista de frota com carro próprio vê: o IBAN que a frota valida e os repasses (o valor é por campanha). */
export interface DriverAccount {
  ownCar: boolean
  iban: string | null
  ibanProofName: string | null
  ibanStatus: 'PENDING' | 'VALIDATED' | 'REJECTED' | null
  ibanNote?: string
  payments?: DriverPayment[] | null
}

const qs = (o: Record<string, string | undefined | null>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v) p.set(k, v)
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** Chaves do TanStack Query: invalidar por prefixo depois de cada mutação. */
export const qk = {
  me: ['me'] as const,
  accountStatus: ['me', 'account-status'] as const,
  mfa: ['me', 'mfa'] as const,
  notificationPreferences: ['me', 'notification-preferences'] as const,
  notifications: ['notifications'] as const,
  notificationInbox: (q: NotificationQuery) => ['notifications', q] as const,
  alerts: ['account-alerts'] as const,
  clock: ['clock'] as const,
  vehicles: ['vehicles'] as const,
  drivers: ['drivers'] as const,
  invitations: ['invitations'] as const,
  catalog: ['vehicle-catalog'] as const,
  adminCatalog: ['admin', 'vehicle-catalog'] as const,
  bodyTypes: ['vehicle-catalog', 'body-types'] as const,
  vehicleRequests: ['vehicle-requests'] as const,
  driverPayments: ['driver-payments'] as const,
  fleetRepasses: ['fleet-repasses'] as const,
  driverAccount: ['driver-account'] as const,
  myFleetRepasses: ['my-fleet-repasses'] as const,
  installers: ['installers'] as const,
  documents: (ownerId?: string) => ['documents', ownerId ?? 'all'] as const,
  inventory: ['inventory'] as const,
  campaigns: ['campaigns'] as const,
  /** A lista da agência: começa por `campaigns`, por isso refresca com as outras listas de campanhas. */
  agencyCampaigns: ['campaigns', 'agency'] as const,
  campaign: (id: string) => ['campaigns', id] as const,
  eligible: (id: string) => ['campaigns', id, 'eligible'] as const,
  dashboard: (id: string) => ['campaigns', id, 'dashboard'] as const,
  positions: (id: string) => ['campaigns', id, 'positions'] as const,
  report: (id: string) => ['campaigns', id, 'report'] as const,
  offers: ['offers'] as const,
  cvs: ['campaign-vehicles'] as const,
  installerJobs: ['installer-jobs'] as const,
  incidents: ['incidents'] as const,
  tracking: ['tracking'] as const,
  payouts: ['payouts'] as const,
  eligibility: ['payouts', 'eligibility'] as const,
  payoutCampaigns: ['payouts', 'campaigns'] as const,
  brandPayments: ['brand-payments'] as const,
  myOrg: ['my-org'] as const,
  company: ['company'] as const,
  finance: ['finance'] as const,
  issues: ['payment-issues'] as const,
  /** Contador do menu: começa por `issues`, por isso refresca sempre que a lista é invalidada. */
  openIssues: ['payment-issues', 'open'] as const,
  /** Uma página da lista de Problemas, com os filtros: começa por `issues`, por isso refresca com as outras. */
  issueList: (query: PaymentIssueQuery) => ['payment-issues', 'list', query] as const,
  issue: (kind: string, id: string) => ['payment-issues', kind, id] as const,
  clients: ['agency-clients'] as const,
  /** Uma página de clientes: começa por `clients`, por isso refresca com as outras. */
  clientList: (query: ClientQuery) => ['agency-clients', query] as const,
  admin: ['admin'] as const,
}

/** Resposta de GET /api/v1/me na API real (UserProfileDto). */
export interface MeResponse {
  id: string
  name: string
  email: string
  phone: string | null
  organizationId: string
  organizationName: string
  organizationType: OrgType
  roles: Role[]
  approval: AccountApproval
  approvalNote: string | null
  directBrand: boolean
  status: UserStatus
  statusReason: string | null
  termsAcceptanceRequired: boolean
  mfaEnabled: boolean
}

/** A API ainda não devolve o white label: fica sem ele. */
export const toCurrentUser = (me: MeResponse): CurrentUser => ({
  id: me.id,
  name: me.name,
  email: me.email,
  orgId: me.organizationId,
  orgName: me.organizationName,
  orgType: me.organizationType,
  roles: me.roles,
  approval: me.approval,
  approvalNote: me.approvalNote,
  directBrand: me.directBrand,
  status: me.status,
  statusReason: me.statusReason,
  termsAcceptanceRequired: me.termsAcceptanceRequired,
  phone: me.phone,
  whiteLabel: null,
})

export const endpoints = {
  // identidade
  personas: () => api.get<Persona[]>('/mock/personas'),
  mockLogin: (userId: string) => api.post<CurrentUser>('/mock/login', { userId }),
  passwordLogin: (email: string, password: string) => api.post<PasswordLoginResult>('/auth/login', { email, password }),
  verifyLoginCode: (ticket: string, code: string) => api.post<CurrentUser>('/auth/login/code', { ticket, code }),
  /** A API real responde 204 (sem corpo); só a demonstração devolve o link que seguiria por e-mail. */
  requestPasswordReset: (email: string) => api.post<{ demoLink: string | null } | undefined>('/auth/password-reset', { email }),
  confirmPasswordReset: (token: string, password: string) => api.post<{ email: string }>('/auth/password-reset/confirm', { token, password }),
  logout: () => api.post('/auth/logout'),
  /** Na API real (GET /api/v1/me) os nomes dos campos são outros: convertidos para o modelo do front. */
  me: () => (API_MODE === 'http' ? api.get<MeResponse>('/me').then(toCurrentUser) : api.get<CurrentUser>('/me')),
  /** Estado da conta (T-00.05): a validação e o que falta enviar, com o motivo quando o último envio foi recusado. */
  accountStatus: () => api.get<AccountStatus>('/me/account-status'),
  /** Conta recusada, depois de corrigir os dados: volta a `PENDING` para nova análise. Só o responsável da conta. */
  resubmitAccount: () => api.post<AccountStatus>('/organizations/current/resubmission'),
  /** Aceita as versões em vigor dos termos de uso e da política de privacidade. */
  acceptLegalTerms: () => api.post<void>('/me/terms-acceptance', { acceptedTerms: true }),
  /** O meu perfil (T-01.01): muda o nome e o telefone e devolve o perfil, como o `me`. */
  changeContact: (body: ContactInput) =>
    API_MODE === 'http' ? api.put<MeResponse>('/me/contact', body).then(toCurrentUser) : api.put<CurrentUser>('/me/contact', body),
  mfaStatus: () => api.get<MfaStatus>('/me/security/mfa'),
  /** Desligar pede um login recente com o código (`401 step_up_required`); a equipa da Via Media recebe `422`. */
  changeMfa: (enabled: boolean) => api.put<MfaStatus>('/me/security/mfa', { enabled }),
  /** Termina todas as sessões da pessoa, incluindo esta. */
  revokeSessions: () => api.post<void>('/me/security/sessions/revoke'),
  notificationPreferences: () => api.get<NotificationPreference[]>('/me/notification-preferences'),
  changeNotificationPreferences: (body: NotificationPreferencesInput) => api.put<NotificationPreference[]>('/me/notification-preferences', body),
  /** Descarrega o ficheiro JSON com o perfil, os veículos, as campanhas, os pagamentos e os consentimentos. */
  exportMyData: () => download('/me/data-export'),
  /** Recusado (`422`, com o motivo) com campanhas em curso ou pagamentos pendentes. Depois do `204`, o token deixa de servir. */
  closeAccount: () => api.post<void>('/me/account-closure', { confirmed: true }),
  /** Dados da própria empresa (T-01.05), com o IBAN validado e o último pedido. Só o responsável da conta. */
  company: () => api.get<Company>('/organizations/current/company'),
  updateCompany: (body: CompanyDataInput) => api.put<Company>('/organizations/current/company', body),
  /** Só a frota: o IBAN novo fica por validar e, até lá, os pagamentos usam o validado. */
  requestCompanyIban: (iban: string, proofFileId: string) => api.post<CompanyIbanRequest>('/organizations/current/iban-requests', { iban, proofFileId }),
  /** O que a API ainda não tem (marca branca, padrões, repasses): por agora só na demonstração. */
  myOrg: () => api.get<Organization>('/me/organization'),
  updateMyOrg: (body: { installDefaults?: InstallDefaults; whiteLabel?: WhiteLabel | null; payoutTracking?: boolean }) =>
    api.put<Organization>('/me/organization', body),
  driverAccount: () => api.get<DriverAccount>('/me/driver-account'),
  /** Independente associado: o que cada frota lhe paga nas campanhas em que entrou por ela. */
  myFleetRepasses: () => api.get<FleetRepasse[]>('/me/fleet-repasses'),
  requestDriverIban: (iban: string, proofName: string) => api.post<DriverAccount>('/me/driver-iban', { iban, proofName }),
  requestIban: (iban: string, proofName: string) => api.post<Organization>('/me/organization/iban', { iban, proofName }),
  myChangeRequest: () => api.get<ChangeRequest | null>('/me/change-request'),
  requestChange: (target: ChangeRequest['target'], note: string) => api.post<ChangeRequest>('/me/change-request', { target, note }),
  myConversion: () => api.get<{ campaignTitle: string; until: string } | null>('/me/independent-conversion'),
  becomeIndependent: (body: Omit<BecomeIndependentInput, 'vehicle'> & { vehicle: VehicleInput | null }) =>
    api.post<{ scheduled: boolean; campaignTitle: string | null; until: string | null }>('/me/become-independent', body),
  /** Cadastro público de agência, marca direta ou frota: conta `PENDING` e e-mail de ativação ao responsável. */
  signup: (body: CompanySignupInput) => api.post<CompanySignupResult>('/signup', body),
  /** Motorista independente (T-00.03): conta, IBAN e veículo `PENDING` e e-mail de ativação; os ficheiros vão depois de entrar. */
  signupIndependent: (body: IndependentSignupInput) => api.post<IndependentSignupResult>('/signup/independent', body),
  /** Independente, depois de entrar: liga o comprovativo bancário (já enviado com uploadFile) ao IBAN do cadastro. */
  sendIbanProof: (fileId: string) => api.post<void>('/organizations/current/iban-proof', { fileId }),
  /** Envia ou reenvia um documento; `409` enquanto o anterior do mesmo tipo está por validar. */
  submitDocument: (body: DocumentSubmission) => api.post<SubmittedDocument>('/documents', body),
  signupExample: (type: SignupType) => api.get<Omit<SignupInput, 'type' | 'directBrand' | 'password'>>(`/mock/signup-example${qs({ type })}`),
  myProfile: () => api.get<DriverProfile>('/me/profile'),
  updateMyProfile: (body: DriverProfile) => api.put<DriverProfile>('/me/profile', body),
  invitation: (token: string) => api.get<{ fleetName: string; contact: string }>(`/invitations/${token}`),
  acceptInvitation: (token: string, body: FleetDriverSignup) => api.post<InvitationAcceptResult>(`/invitations/${token}/accept`, body),
  /** `invitedBy`: a empresa de publicidade que cadastrou o instalador (nas outras contas, null: foi a Via Media). */
  accountInvite: (token: string) =>
    api.get<Pick<AccountInvite, 'kind' | 'roles' | 'companyName' | 'name' | 'email' | 'phone'> & { invitedBy: string | null }>(`/account-invites/${token}`),
  activateAccount: (token: string, body: AccountActivationInput) => api.post<InvitationAcceptResult>(`/account-invites/${token}/accept`, body),
  /** A caixa (T-01.02): mais recentes primeiro, com o `unread` do sino. */
  notifications: ({ unreadOnly, ...page }: NotificationQuery = {}) =>
    api.get<NotificationInbox>(pagedPath('/notifications', { ...page, unreadOnly: unreadOnly || undefined })),
  readNotification: (id: string) => api.post<void>(`/notifications/${id}/read`),
  readAllNotifications: () => api.post<void>('/notifications/read-all'),
  clock: () => api.get<ClockState>('/mock/clock'),
  advanceClock: (hours: number) => api.post<ClockState>('/mock/clock/advance', { hours }),
  clockBack: () => api.post<ClockState>('/mock/clock/back'),
  /** Demo: o próximo passo de cada campanha, e avançar o relógio até ele. */
  campaignNextSteps: () => api.get<{ campaignId: string; title: string; label: string; at: string | null }[]>('/mock/clock/next-steps'),
  clockNext: (campaignId: string) => api.post<ClockState & { label: string }>('/mock/clock/next', { campaignId }),
  resetDemo: () => api.post('/mock/reset'),

  // frota
  vehicles: () => api.get<Vehicle[]>('/vehicles'),
  createVehicle: (body: VehicleInput) => api.post<Vehicle>('/vehicles', body),
  assignDriver: (vehicleId: string, driverId: string | null, version: number) => api.put<Vehicle>(`/vehicles/${vehicleId}/driver`, { driverId, version }),
  importVehicles: (csv: string) => api.post<{ jobId: string }>('/vehicles/import', { csv }),
  job: (id: string) => api.get<Job>(`/jobs/${id}`),
  drivers: () => api.get<(User & { vehicle: Vehicle | null })[]>('/drivers'),
  importDrivers: (csv: string) => api.post<{ created: number; errors: string[] }>('/drivers/import', { csv }),
  createDriver: (body: DriverInput) => api.post<(User & { vehicle: Vehicle | null }) | { invited: FleetInvite['kind']; name: string }>('/drivers', body),
  lookupDriver: (nif: string) => api.get<DriverLookup | null>(`/drivers/lookup?nif=${nif}`),
  fleetConnections: () =>
    api.get<{ links: { userId: string; name: string; email: string; plate: string | null; since: string }[]; invites: FleetInvite[] }>('/fleet/connections'),
  fleetCampaignInvites: (campaignId: string) => api.get<CampaignInvite[]>(`/fleet/campaign-invites?campaignId=${campaignId}`),
  myInvites: () => api.get<{ fleet: FleetInvite[]; campaigns: CampaignInvite[] }>('/me/invites'),
  answerFleetInvite: (id: string, accept: boolean) => api.post<FleetInvite>(`/me/fleet-invites/${id}/answer`, { accept }),
  answerCampaignInvite: (id: string, accept: boolean) => api.post<CampaignInvite>(`/me/campaign-invites/${id}/answer`, { accept }),
  updateDriver: (id: string, body: DriverInput) => api.put<User & { vehicle: Vehicle | null }>(`/drivers/${id}`, body),
  decideDriverIban: (id: string, approve: boolean, note?: string) =>
    api.post<User & { vehicle: Vehicle | null }>(`/drivers/${id}/iban-decision`, { approve, note }),
  driverPayments: () => api.get<DriverPayment[]>('/fleet/driver-payments'),
  markDriverPayment: (key: string, paid: boolean) => api.post<DriverPayment>(`/fleet/driver-payments/${encodeURIComponent(key)}`, { paid }),
  /** Marca vários repasses como pagos de uma vez. */
  markDriverPayments: (keys: string[]) => api.post<{ count: number }>('/fleet/driver-payments/batch', { keys }),
  /** As campanhas em que a frota paga aos motoristas, com o valor e o que falta pagar. */
  fleetRepasses: () => api.get<RepasseCampaign[]>('/fleet/repasses'),
  campaignDriverPayouts: (campaignId: string) => api.get<CampaignDriverPayouts>(`/fleet/campaigns/${campaignId}/driver-payouts`),
  /** Um valor por mês para todos os motoristas da campanha; os meses já pagos ficam com o valor que tinham. */
  setCampaignDriverRate: (campaignId: string, amount: number) => api.put<{ rate: number }>(`/fleet/campaigns/${campaignId}/driver-payouts/rate`, { amount }),
  /** Marcas e modelos aceites, com as categorias que cada modelo faz (público). */
  vehicleCatalog: () => api.get<CatalogBrand[]>('/vehicle-catalog'),
  /** Tipos de carroçaria (público): envia-se o `code`. */
  bodyTypes: () => api.get<BodyTypeOption[]>('/vehicle-catalog/body-types'),
  /** Administração da lista (T-08.06, por agora só na demonstração): data da última atualização e modelos incluídos. */
  adminVehicleCatalog: () => api.get<VehicleCatalogInfo>('/admin/vehicle-catalog'),
  vehicleRequests: () => api.get<VehicleRequest[]>('/vehicle-requests'),
  requestVehicle: (body: { brand: string; model: string; note: string }) => api.post<VehicleRequest>('/vehicle-requests', body),
  invitations: (fleetId: string) => api.get<Invitation[]>(`/fleets/${fleetId}/invitations`),
  invite: (fleetId: string, contact: string) => api.post<Invitation>(`/fleets/${fleetId}/invitations`, { contact }),
  documents: (ownerId?: string) => api.get<AccountDocument[]>(`/documents${qs({ ownerId })}`),
  inventory: (district?: string, category?: string) => api.get<InventoryRow[]>(`/inventory${qs({ district, category })}`),
  inventoryKm: () => api.get<InventoryKmRow[]>('/inventory/km-average'),

  // campanhas
  quote: (input: PricingQuoteInput) => api.post<PricingQuote>('/pricing/quote', input),
  campaigns: () => api.get<Campaign[]>('/campaigns'),
  /** A lista da agência (T-02.01): a API devolve uma página, da mais recente para a mais antiga; pede a maior (100). */
  agencyCampaigns: (query: { page?: number; size?: number } = {}) => api.page<CampaignSummary>('/campaigns', { size: MAX_PAGE_SIZE, ...query }),
  campaign: (id: string) => api.get<Campaign>(`/campaigns/${id}`),
  /** A campanha da própria empresa de publicidade, para o formulário (T-02.02). */
  agencyCampaign: (id: string) => api.get<CampaignDetail>(`/campaigns/${id}`),
  createCampaign: (body: CampaignInput) => api.post<CampaignDetail>('/campaigns', body),
  updateCampaign: (id: string, body: CampaignInput & { version: number }) => api.put<CampaignDetail>(`/campaigns/${id}`, body),
  publishCampaign: (id: string) => api.post<CampaignDetail>(`/campaigns/${id}/publish`),
  cancelCampaign: (id: string) => api.post<Campaign>(`/campaigns/${id}/cancel`),
  agencyOverview: () => api.get<AgencyOverview>('/agency/overview'),
  agencyPayments: () => api.get<AgencyPayments>('/agency/payments'),
  agencyReceipts: () => api.get<PayoutRequest[]>('/agency/receipts'),
  decideAgencyPayment: (id: string, decision: 'OK' | 'PAY' | 'REJECT', note?: string) =>
    api.post<PayoutRequest>(`/agency/payments/${id}/decision`, { decision, note }),
  updateBrandPayment: (id: string, body: { amount: number; dueOn: string }) => api.put<Receivable>(`/agency/receivables/${id}`, body),
  markBrandPaymentPaid: (id: string) => api.post<Receivable>(`/agency/receivables/${id}/mark-paid`),
  /** A empresa de publicidade dá baixa da prestação que pagou à Via Media; a Via Media confirma depois. */
  markPlatformPaymentPaid: (id: string) => api.post<Receivable>(`/agency/platform-payments/${id}/mark-paid`),
  /** Dá baixa de vários pagamentos de uma vez: recibos conferidos e prestações à Via Media. */
  markAgencyPaymentsPaid: (ids: string[], proofName?: string) => api.post<{ count: number }>('/agency/payments/batch-paid', { ids, proofName }),
  /** Ficheiro SEPA (XML) com as transferências selecionadas, para importar no homebanking. Devolve o nome do ficheiro. */
  agencyPaymentFile: (ids: string[]) => download(`/agency/payment-file?ids=${encodeURIComponent(ids.join(','))}`),
  /** Marcas da agência, por nome. A API devolve uma página; por omissão pede a maior (100). */
  clients: (query: ClientQuery = {}) => api.page<Client>('/agency/clients', { size: MAX_PAGE_SIZE, ...query }),
  createClient: (body: ClientInput) => api.post<Client>('/agency/clients', body),
  updateClient: (id: string, body: ClientInput) => api.put<Client>(`/agency/clients/${id}`, body),
  brandPayments: () => api.get<BrandPayment[]>('/brand/payments'),
  /** A marca marca que pagou, com o comprovativo da transferência: fica pago na hora e a agência é avisada. */
  markBrandPaymentsPaid: (ids: string[], proofName: string) => api.post<{ count: number }>('/brand/payments/batch-paid', { ids, proofName }),
  /** Quem recebeu reporta um problema com um pagamento já pago; quem pagou é avisado. */
  reportPaymentIssue: (body: { kind: IssueKind; id: string; reason: PaymentIssueReason; note?: string }) =>
    api.post<PaymentIssueDetail>('/payment-issues', body),
  /**
   * Problemas: as conversas sobre pagamentos já pagos. A API devolve uma página e filtra por `resolved` (só os
   * resolvidos ou só os por resolver) e `kind`; por omissão pede a página maior (100).
   */
  paymentIssues: (query: PaymentIssueQuery = {}) => api.page<PaymentIssueRow>('/payment-issues', { size: MAX_PAGE_SIZE, ...query }),
  /** Quantos problemas estão por resolver: pede uma página de 1 e lê o total. */
  openPaymentIssuesCount: () => api.page<PaymentIssueRow>('/payment-issues', { resolved: false, size: 1 }).then((p) => p.totalElements),
  paymentIssue: (kind: string, id: string) => api.get<PaymentIssueDetail>(`/payment-issues/${kind}/${id}`),
  /** Mensagem na conversa: texto (até 2000 caracteres) e/ou o id de um ficheiro já enviado com `uploadFile`. */
  sendIssueMessage: (kind: string, id: string, body: { text?: string; fileId?: string }) =>
    api.post<PaymentIssueDetail>(`/payment-issues/${kind}/${id}/messages`, body),
  escalateIssue: (kind: string, id: string, note?: string) => api.post<PaymentIssueDetail>(`/payment-issues/${kind}/${id}/escalate`, { note }),
  /** Uma das partes (ou a Via Media, com nota obrigatória) dá o problema por resolvido; os outros são avisados. */
  resolvePaymentIssue: (kind: string, id: string, note?: string) => api.post<PaymentIssueDetail>(`/payment-issues/${kind}/${id}/resolve`, { note }),
  campaignPhotos: (id: string, plate: string) => api.get<Photo[]>(`/campaigns/${id}/photos${qs({ plate })}`),
  /** Os instaladores ligados à agência e os convites por aceitar (a API não pagina nem filtra esta lista). */
  installers: () => api.get<{ linked: AgencyInstaller[]; invites: InstallerInvite[] }>('/agency/installers'),
  /** O instalador com este NIF, ou `null` se ainda não tem conta (a API responde 404). */
  lookupInstaller: (nif: string) =>
    api.get<{ id: string; name: string; linked: boolean }>(`/agency/installers/lookup${qs({ nif })}`).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 404) return null
      throw e
    }),
  addInstaller: (body: InstallerInput) => api.post<InstallerRegistration>('/agency/installers', body),
  /** Remove só a ligação à agência: a conta do instalador e as outras ligações ficam. */
  removeInstaller: (id: string) => api.del<void>(`/agency/installers/${id}`),
  dashboard: (id: string) => api.get<CampaignDashboard>(`/campaigns/${id}/dashboard`),
  positions: (id: string) => api.get<VehiclePosition[]>(`/campaigns/${id}/positions`),
  report: (id: string) => api.get<CampaignReport>(`/campaigns/${id}/report`),
  /** Para a frota, também os carros dos independentes associados (`linked`): esses recebem um convite. */
  eligibleVehicles: (id: string) =>
    api.get<{ vehicle: Vehicle; reason: string | null; linked?: { userId: string; userName: string } | null }[]>(`/campaigns/${id}/eligible-vehicles`),
  offers: (campaignId?: string) => api.get<Offer[]>(`/offers${qs({ campaignId })}`),
  pledge: (campaignId: string, vehiclesOffered: number) => api.post<Offer>(`/campaigns/${campaignId}/offers`, { vehiclesOffered }),
  acceptTerms: (offerId: string) => api.post<Offer>(`/offers/${offerId}/accept`),
  /** Escolha, termos e reserva num só pedido (frota com as matrículas; o independente com o próprio carro). */
  participate: (campaignId: string, vehicleIds: string[]) =>
    api.post<{ offer: Offer; campaignVehicles: CampaignVehicle[]; invited: number }>(
      `/campaigns/${campaignId}/participate`,
      { vehicleIds },
      { idempotent: true },
    ),
  assignVehicles: (offerId: string, vehicleIds: string[]) =>
    api.put<{ offer: Offer; campaignVehicles: CampaignVehicle[] }>(`/offers/${offerId}/vehicles`, { vehicleIds }, { idempotent: true }),
  campaignVehicles: (campaignId?: string) => api.get<CampaignVehicle[]>(`/campaign-vehicles${qs({ campaignId })}`),
  confirm: (cvId: string, stage: 'T48' | 'T24', answer: 'ACCEPT' | 'DECLINE') =>
    api.post<CampaignVehicle>(`/campaign-vehicles/${cvId}/confirm`, { stage, answer }, { idempotencyKey: `${cvId}-${stage}-${answer}` }),
  withdraw: (cvId: string, body: { reason: string; attachmentName?: string | null; declaration?: string | null }) =>
    api.post<Withdrawal>(`/campaign-vehicles/${cvId}/withdraw`, body),

  // instalação e fotos
  nonce: () => api.post<CaptureNonce>('/captures/nonce'),
  installerJobs: () => api.get<InstallerJob[]>('/installer/jobs'),
  beforePhotos: (cvId: string, photos: CapturePackage[]) => api.post<CampaignVehicle>(`/installations/${cvId}/before`, { photos }),
  addDamage: (cvId: string, photos: CapturePackage[], note: string) => api.post<CampaignVehicle>(`/installations/${cvId}/damage`, { photos, note }),
  rejectDamage: (cvId: string) => api.post<CampaignVehicle>(`/installations/${cvId}/reject-damage`),
  noShow: (cvId: string) => api.post<CampaignVehicle>(`/installations/${cvId}/no-show`),
  completeInstall: (cvId: string, photos: CapturePackage[], checklist: Record<string, boolean>) =>
    api.post<CampaignVehicle>(`/installations/${cvId}/complete`, { photos, checklist }),
  completeRemoval: (cvId: string, before: CapturePackage[], after: CapturePackage[]) =>
    api.post<CampaignVehicle>(`/removals/${cvId}/complete`, { before, after }),
  photos: (cvId: string) => api.get<Photo[]>(`/photos${qs({ campaignVehicleId: cvId })}`),
  incidents: () => api.get<Incident[]>('/incidents'),
  reportIncident: (body: { campaignVehicleId: string; type: IncidentType; description: string }) => api.post<Incident>('/incidents', body),

  // GPS
  tracking: () => api.get<TrackingStatus>('/tracking/me'),
  trackingConsent: (consent: boolean) => api.post<TrackingStatus>('/tracking/consent', { consent }),
  trackingBatch: (points: GpsPoint[]) => api.post<{ accepted: number; rejected: Record<string, number>; km: number }>('/tracking/batch', { points }),

  // pagamentos (beneficiário)
  payouts: () => api.get<PayoutRequest[]>('/payout-requests'),
  paymentProofs: () => api.get<PaymentProof[]>('/admin/payment-proofs'),
  attachBatchProof: (id: string, proofName: string) => api.post<PaymentBatch>(`/finance/batches/${id}/proof`, { proofName }),
  /** Funil do cadastro: sem `id` começa um registo; com `id`, regista o erro. A conclusão é feita pelo próprio cadastro (`trackId`). */
  trackSignup: (body: { id?: string; type: 'FLEET' | 'INDEPENDENT' | 'AGENCY'; step?: 'STARTED' | 'ERROR'; errorGroup?: string }) =>
    api.post<{ id: string }>('/signup/track', body),
  allReceipts: () => api.get<PayoutRequest[]>('/admin/receipts'),
  payoutEligibility: () => api.get<PayoutEligibility[]>('/payout-requests/eligibility'),
  /** Frota ou independente: as campanhas em que recebe, e se já recebeu tudo em cada uma. */
  payoutCampaigns: () => api.get<PaymentCampaign[]>('/payout-requests/campaigns'),
  requestPayout: (campaignId: string, fileName: string) => api.post<PayoutRequest>('/payout-requests', { campaignId, fileName }, { idempotent: true }),

  // financeiro (menu da administração)
  validatePayout: (id: string, decision: 'APPROVE' | 'REJECT', note?: string) => api.post<PayoutRequest>(`/payout-requests/${id}/validate`, { decision, note }),
  /** As prestações que as empresas de publicidade pagam à Via Media. */
  platformReceivables: () => api.get<Receivable[]>('/finance/receivables'),
  /** As campanhas pagas pela Via Media, com o estado geral (concluída ou não) de cada lado. */
  paymentCampaigns: () => api.get<PaymentCampaign[]>('/finance/payment-campaigns'),
  markReceivablePaid: (id: string, proofName: string) =>
    api.post<Receivable>(`/finance/receivables/${id}/mark-paid`, { proofName }, { idempotencyKey: `rcv-${id}` }),
  organizations: () => api.get<Organization[]>('/finance/organizations'),
  batches: () => api.get<PaymentBatch[]>('/finance/batches'),
  createBatch: (payoutIds: string[]) => api.post<PaymentBatch>('/finance/batches', { payoutIds }, { idempotent: true }),
  /** Dar baixa num pagamento sozinho, feito à parte no banco (fora do XML). */
  markPayoutsPaid: (ids: string[]) => api.post<PayoutRequest[]>('/finance/payouts/mark-paid', { ids }, { idempotencyKey: `payouts-paid-${ids.join('-')}` }),
  markBatchPaid: (id: string) => api.post<PaymentBatch>(`/finance/batches/${id}/mark-paid`, {}, { idempotencyKey: `batch-paid-${id}` }),

  // administração
  overview: () => api.get<AdminOverview>('/admin/overview'),
  accountReviews: () => api.get<AccountReview[]>('/admin/accounts'),
  decideAccount: (id: string, approve: boolean, note?: string) => api.post<Organization>(`/admin/accounts/${id}/decision`, { approve, note }),
  ibanRequests: () => api.get<Organization[]>('/admin/iban-requests'),
  decideIban: (id: string, approve: boolean, note?: string) => api.post<Organization>(`/admin/iban-requests/${id}/decision`, { approve, note }),
  changeRequests: () => api.get<ChangeRequest[]>('/admin/change-requests'),
  resolveChangeRequest: (id: string, note: string) => api.post<ChangeRequest>(`/admin/change-requests/${id}/resolve`, { note }),
  campaignFinance: () => api.get<CampaignFinanceRow[]>('/admin/campaign-finance'),
  /** Sem estado: a fila de revisão. Com estado (separados por vírgula): por exemplo, também os aprovados. */
  reviewDocuments: (status?: string) => api.get<PlatformDocument[]>(`/admin/documents${qs({ status })}`),
  decideDocument: (id: string, approve: boolean, note?: string) => api.post<PlatformDocument>(`/admin/documents/${id}/decision`, { approve, note }),
  users: () => api.get<(User & { orgName: string; reputation: number | null; warning?: string | null; effectivePerms?: Perms })[]>('/admin/users'),
  teamRoles: () => api.get<(TeamRoleDef & { people: number })[]>('/admin/team-roles'),
  createTeamRole: (r: { name: string; description: string; perms: Perms }) => api.post<TeamRoleDef>('/admin/team-roles', r),
  updateTeamRole: (id: string, r: { name: string; description: string; perms: Perms }) => api.put<TeamRoleDef>(`/admin/team-roles/${id}`, r),
  deleteTeamRole: (id: string) => api.del<{ ok: true }>(`/admin/team-roles/${id}`),
  setTeamAccess: (userId: string, teamRoleId: string, perms: Perms | null) => api.put<User>(`/admin/users/${userId}/team-access`, { teamRoleId, perms }),
  setUserStatus: (id: string, status: User['status'], reason?: string) => api.post<User>(`/admin/users/${id}/status`, { status, reason }),
  /** Nome, e-mail e telefone; na equipa da Via Media, também os acessos. */
  updateUser: (id: string, body: { name: string; email: string; phone: string; roles?: Role[] }) => api.put<User>(`/admin/users/${id}`, body),
  accountInvites: () => api.get<AccountInvite[]>('/admin/account-invites'),
  createAccountInvite: (body: AccountInviteInput) => api.post<AccountInvite>('/admin/account-invites', body),
  cancelAccountInvite: (id: string) => api.post<AccountInvite>(`/admin/account-invites/${id}/cancel`),
  decideVehicleRequest: (id: string, add: boolean, categories: string[], note?: string) =>
    api.post<VehicleRequest>(`/admin/vehicle-requests/${id}/decision`, { add, categories, note }),
  markCatalogUpdated: () => api.post<VehicleCatalogInfo>('/admin/vehicle-catalog/updated'),
  /** Inclui ou corrige um modelo à mão: o ano a partir do qual faz cada categoria. */
  saveCatalogModel: (m: CatalogExtra) => api.post<VehicleCatalogInfo>('/admin/vehicle-catalog/models', m),
  /** Aplica as mudanças escolhidas do CSV da Uber e marca a lista como atualizada hoje. */
  importCatalog: (rows: CatalogExtra[]) => api.post<VehicleCatalogInfo>('/admin/vehicle-catalog/import', { rows }),
  /** Ficha da conta: nome, e-mail, morada e código postal. */
  updateOrganization: (id: string, body: { name: string; email: string; address: string; postalCode: string }) =>
    api.put<Organization>(`/admin/organizations/${id}`, body),
  setAgencyPackage: (id: string, servicePackage: ServicePackage) => api.put<Organization>(`/admin/organizations/${id}/package`, { servicePackage }),
  setAgencyPaymentFile: (id: string, enabled: boolean) => api.put<Organization>(`/admin/organizations/${id}/payment-file`, { enabled }),
  withdrawals: () => api.get<Withdrawal[]>('/admin/withdrawals'),
  alertTemplates: () => api.get<Record<'WARNING' | 'BLOCK', string> | null>('/admin/alert-templates'),
  saveAlertTemplates: (t: Record<'WARNING' | 'BLOCK', string>) => api.put<Record<'WARNING' | 'BLOCK', string>>('/admin/alert-templates', t),
  accountAlerts: () => api.get<AccountAlert[]>('/admin/account-alerts'),
  sendAccountAlert: (body: AccountAlertInput) => api.post<AccountAlert>('/admin/account-alerts', body),
  closeAccountAlert: (id: string, note?: string) => api.post<AccountAlert>(`/admin/account-alerts/${id}/close`, { note }),
  decideAppeal: (id: string, accept: boolean, answer: string) => api.post<AccountAlert>(`/admin/account-alerts/${id}/appeal`, { accept, answer }),
  myAccountAlerts: () => api.get<AccountAlert[]>('/me/account-alerts'),
  markAlertSeen: (id: string) => api.post<AccountAlert>(`/me/account-alerts/${id}/seen`),
  appealAlert: (id: string, text: string) => api.post<AccountAlert>(`/me/account-alerts/${id}/appeal`, { text }),
  blockedAccount: () => api.get<BlockedAccountInfo>('/me/blocked-account'),
  decideWithdrawal: (id: string, decision: 'ACCEPTED' | 'WARNED' | 'BLOCKED', note?: string) =>
    api.post<Withdrawal>(`/admin/withdrawals/${id}/decision`, { decision, note }),
  resolveIncident: (id: string, resolution: string, resume: boolean) => api.post<Incident>(`/incidents/${id}/resolve`, { resolution, resume }),
  allCampaignVehicles: () => api.get<CampaignVehicle[]>('/admin/campaign-vehicles'),
  adminVehicles: () => api.get<AdminVehicleRow[]>('/admin/vehicles'),
  pricingRules: () => api.get<PricingRules>('/admin/pricing-rules'),
  plans: () => api.get<ServicePlan[]>('/plans'),
  adminPlans: () => api.get<ServicePlan[]>('/admin/plans'),
  createPlan: (body: ServicePlanInput) => api.post<ServicePlan>('/admin/plans', body),
  updatePlan: (id: string, body: ServicePlanInput) => api.put<ServicePlan>(`/admin/plans/${id}`, body),
  archivePlan: (id: string, archived: boolean) => api.post<ServicePlan>(`/admin/plans/${id}/archive`, { archived }),
  planCharges: () => api.get<PlanCharge[]>('/admin/plan-charges'),
  markPlanChargePaid: (id: string) => api.post<PlanCharge>(`/admin/plan-charges/${id}/paid`),
  setAgencyPlan: (id: string, planId: string) => api.put<Organization>(`/admin/organizations/${id}/plan`, { planId }),
  myPlan: () => api.get<MyPlan>('/me/plan'),
  changeMyPlan: (planId: string) => api.put<MyPlan>('/me/plan', { planId }),
  savePricingRules: (rules: PricingRules) => api.put<PricingRules>('/admin/pricing-rules', rules),
  audit: () => api.get<AuditEntry[]>('/admin/audit'),
  verifyAudit: () => api.get<{ ok: boolean; brokenAt: number | null; checked: number }>('/admin/audit/verify'),

  // Ficheiros (RNF-08): o envio completo está em uploadFile (shared/api/files).
  fileUploadSlot: (body: { fileName: string; contentType: string; sizeBytes: number }) => api.post<UploadSlot>('/files/uploads', body),
  file: (id: string) => api.get<UploadedFile>(`/files/${id}`),
  /** Link assinado e temporário (poucos minutos): pedir quando a pessoa abre o ficheiro, não guardar. */
  fileDownloadUrl: (id: string) => api.get<{ url: string; expiresAt: string }>(`/files/${id}/download-url`),
  /** Vários ficheiros num ZIP (ex.: recibos de uma campanha). */
  downloadFiles: (ids: string[], name: string) => download(`/files/archive${qs({ ids: ids.join(','), name })}`),
}
