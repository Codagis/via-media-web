// Contratos da API /api/v1. Quando a midia-movel-api publicar /v3/api-docs,
// este ficheiro passa a ser gerado pelo orval (ver README) e deixa de ser escrito à mão.

export type Role =
  | 'FLEET_MANAGER'
  | 'FLEET_DRIVER'
  | 'INDEPENDENT_DRIVER'
  | 'INSTALLER'
  | 'AGENCY_ADMIN'
  | 'AGENCY_USER'
  | 'ADVERTISER_USER'
  | 'PLATFORM_ADMIN'
  | 'PLATFORM_OPS'
  | 'PLATFORM_FINANCE'

export type OrgType = 'FLEET' | 'INDEPENDENT' | 'AGENCY' | 'ADVERTISER' | 'INSTALLER_COMPANY' | 'PLATFORM'
export type PaymentModel = 'DIRECT' | 'VIA_FLEET'
/** As categorias das campanhas. PREMIUM junta o Uber Comfort e o Uber Black (reunião de 24/11). */
export type Category = 'STANDARD' | 'GREEN' | 'PLUS' | 'PREMIUM'
/** As categorias da lista da Uber, como lá estão: Comfort e Black separados. Ambas dão Premium nas campanhas. */
export type UberCategory = 'STANDARD' | 'GREEN' | 'PLUS' | 'COMFORT' | 'BLACK'
/** A conta só opera depois de a administração da Via Media a validar. */
export type AccountApproval = 'PENDING' | 'APPROVED' | 'REJECTED'
/** Encerrada: a própria pessoa encerrou a conta (T-01.01); não entra e fica sem dados pessoais. */
export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'BLOCKED' | 'CLOSED'

/** Padrões da empresa para todas as campanhas: remoção, prazo de reclamação e política para viaturas com dano. */
export interface InstallDefaults {
  doesRemoval: boolean
  removalConditions: string
  /** null: sem prazo de reclamação. */
  claimDays: number | null
  damagePolicy: DamagePolicy
}

/** Pacote de serviços da empresa de publicidade, definido pela Via Media. */
export type ServicePackage = 'WITH_PAYMENTS' | 'PLATFORM_ONLY'

/**
 * Planos das empresas de publicidade (reunião de 27/11): a Via Media cobra por carro ativo e por mês, e cada plano
 * desbloqueia funções. Lançar campanhas está em todos.
 */
export type PlanFeature = 'CAMPAIGNS' | 'KM_TRACKING' | 'MUNICIPAL_LICENSES' | 'BATCH_PAYMENTS' | 'VIA_MEDIA_PAYMENTS' | 'CATEGORIES' | 'INSTALLERS' | 'NO_SHOW'

export interface ServicePlan {
  id: string
  name: string
  description: string
  /** Euros por carro ativo e por mês, sem IVA. */
  pricePerVehicle: number
  features: PlanFeature[]
  /** Arquivado: deixa de aparecer para escolher; quem já o tem continua nele. */
  archived?: boolean
  /** Quantas empresas de publicidade estão no plano (só na lista da administração). */
  agencies?: number
}

export type ServicePlanInput = Pick<ServicePlan, 'name' | 'description' | 'pricePerVehicle' | 'features'>

/** A cobrança do plano: gerada quando a campanha ativa, nas datas em que se pagam os participantes. */
export interface PlanCharge {
  id: string
  agencyOrgId: string
  agencyName: string
  campaignId: string
  campaignTitle: string
  planName: string
  vehicles: number
  months: number
  pricePerVehicle: number
  amount: number
  dueOn: string
  status: 'PENDING' | 'PAID'
  paidAt: string | null
}

export interface MyPlan {
  plan: ServicePlan
  plans: ServicePlan[]
  charges: PlanCharge[]
}

/** Independente: isento de IVA recebe só o valor da campanha; no regime normal recebe o valor + 23%. */
export type VatRegime = 'EXEMPT' | 'NORMAL'

/** Marca branca da empresa de publicidade: logo e cores próprias na área dela e na das marcas clientes. */
export interface WhiteLabel {
  logoUrl: string | null
  primaryColor: string
  secondaryColor: string
}

/** Pedido de IBAN novo: só passa a valer depois de a administração conferir o comprovativo bancário. */
export interface IbanRequest {
  iban: string
  proofName: string
  requestedAt: string
  status: 'PENDING' | 'REJECTED'
  note?: string
}

export interface Organization {
  id: string
  type: OrgType
  name: string
  nif: string
  /** IBAN já validado pela administração. */
  iban: string | null
  ibanProofName: string | null
  ibanRequest: IbanRequest | null
  email: string
  address: string
  postalCode?: string
  district?: string
  municipality?: string
  managerName: string
  managerEmail: string
  managerPhone: string
  approval: AccountApproval
  approvalNote?: string
  paymentModel: PaymentModel | null
  reputation: number | null
  createdAt: string
  installDefaults?: InstallDefaults
  whiteLabel?: WhiteLabel
  /** Marca com contrato direto: entra como empresa de publicidade e lança as próprias campanhas. */
  directBrand?: boolean
  /** Marca: a empresa de publicidade que a cadastrou. */
  agencyOrgId?: string
  logoUrl?: string | null
  /** Empresa de publicidade: o plano contratado (preço por carro e funções). */
  planId?: string
  /** Empresa de publicidade: com ou sem os pagamentos feitos pela Via Media (vem do plano). */
  servicePackage?: ServicePackage
  /** Empresa de publicidade: pode gerar o ficheiro XML do banco em A pagar. Quem liga é a Via Media; vem desligado. */
  paymentFile?: boolean
  /** Motorista independente. As frotas faturam sempre com IVA. */
  vatRegime?: VatRegime
  /** Frota: usa a área de repasses da Via Media para marcar o que já pagou aos motoristas com carro próprio. */
  payoutTracking?: boolean
  /** Instalador: as empresas de publicidade e marcas para quem trabalha. */
  installerFor?: string[]
}

/**
 * Dados da própria empresa (GET /organizations/current/company). O IBAN vem mascarado e é o validado: enquanto há um
 * pedido por decidir, os pagamentos continuam a usá-lo. Só a frota tem IBAN.
 */
export interface Company {
  id: string
  type: OrgType
  name: string
  taxNumber: string
  email: string
  address: string | null
  postalCode: string | null
  district: string | null
  municipality: string | null
  managerName: string | null
  managerEmail: string | null
  managerPhone: string | null
  approval: AccountApproval
  approvalNote: string | null
  iban: string | null
  createdAt: string
  /** O pedido de IBAN mais recente, já decidido ou não. */
  ibanRequest: CompanyIbanRequest | null
}

export interface CompanyIbanRequest {
  id: string
  iban: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  note: string | null
  proofSent: boolean
  requestedAt: string
}

/** PUT /organizations/current/company: tudo obrigatório; o NIF não muda. */
export interface CompanyDataInput {
  name: string
  email: string
  address: string
  postalCode: string
  district: string
  municipality: string
  managerName: string
  managerEmail: string
  managerPhone: string
}

/** Cliente da empresa de publicidade: a marca entra só para acompanhar as suas campanhas. */
export interface ClientInput {
  name: string
  nif: string
  email: string
  address: string
  postalCode: string
  district: string
  municipality: string
  managerName: string
  managerPhone: string
}

/** Marca cliente da agência, como a API a devolve (AgencyClientDto). */
export interface Client {
  id: string
  name: string
  nif: string
  email: string
  address: string | null
  postalCode: string | null
  district: string | null
  municipality: string | null
  managerName: string | null
  managerEmail: string | null
  managerPhone: string | null
  approval: AccountApproval
  /** O motivo, só quando a marca foi recusada. */
  approvalNote: string | null
  campaigns: number
  createdAt: string
}

/** Pesquisa (nome, NIF ou e-mail), estado da validação e página da lista de clientes. */
export type ClientQuery = { q?: string; approval?: AccountApproval; page?: number; size?: number }

/** Dados que o motorista escreve no cadastro e pode corrigir na área "Dados" da app. */
export interface DriverProfile {
  name: string
  email: string
  phone: string
  nif: string
  /** Só o independente: isento de IVA ou regime normal. */
  vatRegime?: VatRegime
}

/**
 * Motorista de frota pelo link (`POST /invitations/{token}/accept`): com carro próprio, envia também o IBAN, que a
 * frota valida. O comprovativo do IBAN envia-se depois de entrar.
 */
export interface FleetDriverSignup {
  name: string
  email: string
  phone: string
  ownCar: boolean
  /** Só com `ownCar`. */
  iban?: string
}

/** Motorista de frota que passou a ter carro próprio ou abriu empresa. */
/**
 * Convite de uma frota a quem já tem conta (o NIF é a chave): o motorista de outra frota muda para ela, ou o
 * independente passa a trabalhar também com ela. A pessoa responde na app.
 */
export interface FleetInvite {
  id: string
  kind: 'TRANSFER' | 'LINK'
  userId: string
  userName: string
  fleetOrgId: string
  fleetName: string
  fromOrgName: string | null
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED'
  createdAt: string
  answeredAt: string | null
}

/**
 * O que a frota vê ao escrever um NIF que já tem conta: só o nome, para confirmar a pessoa. O contacto e o carro
 * só chegam depois de ela aceitar o convite.
 */
export type DriverLookup = { kind: 'TRANSFER' | 'LINK'; name: string } | { kind: 'BLOCKED'; name: string; reason: string }

/** Independente que trabalha também com uma frota: a frota pode convidá-lo para campanhas, e nessas recebe ela. */
export interface FleetLink {
  fleetOrgId: string
  independentOrgId: string
  userId: string
  since: string
}

/** A frota convida um independente associado para uma campanha; ele aceita na app e participa pela frota. */
export interface CampaignInvite {
  id: string
  /** O que a frota paga ao independente por mês nesta campanha, se já o indicou (só na leitura do convite). */
  rate?: number | null
  campaignId: string
  campaignTitle: string
  advertiserName: string
  startsOn: string
  endsOn: string
  installation: { date: string; time: string; location: string }
  fleetOrgId: string
  fleetName: string
  userId: string
  userName: string
  vehicleId: string
  plate: string
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED'
  createdAt: string
  answeredAt: string | null
}

/** O motorista de frota passa a independente: o que falta à conta nova (o resto já está no perfil). */
export interface BecomeIndependentInput {
  nif: string
  vatRegime: VatRegime
  iban: string
  ibanProofName: string
  /** Motorista com carro próprio na frota: o carro vai com ele. Sem isso, regista o carro novo. */
  bringOwnCar: boolean
  vehicle: VehicleInput | null
}

/** Passagem marcada para o fim da campanha em que o carro próprio está. */
export interface PendingConversion {
  id: string
  userId: string
  input: BecomeIndependentInput
  vehicleId: string
  campaignTitle: string
  until: string
  createdAt: string
}

export interface ChangeRequest {
  id: string
  userId: string
  userName: string
  orgName: string
  target: 'INDEPENDENT' | 'FLEET'
  note: string
  status: 'PENDING' | 'DONE'
  resolution?: string
  createdAt: string
}

/** As áreas do painel da Via Media e o nível de cada pessoa da equipa em cada uma. */
export type AreaKey =
  'dashboard' | 'accounts' | 'users' | 'team' | 'documents' | 'vehicles' | 'campaigns' | 'payments' | 'pricing' | 'operation' | 'problems' | 'audit'
export type AccessLevel = 'none' | 'view' | 'manage'
export type Perms = Record<AreaKey, AccessLevel>

/** Cargo da equipa: um conjunto de permissões. Os de base vêm configurados; os outros cria-os a administração. */
export interface TeamRoleDef {
  id: string
  name: string
  description: string
  builtIn: boolean
  perms: Perms
}

export interface User {
  id: string
  orgId: string
  name: string
  email: string
  phone: string
  nif?: string
  /** Conta criada pelo cadastro: na demonstração, aparece na tela de entrada. */
  signedUp?: boolean
  /** Só na demonstração: a senha definida em "Esqueci a senha" (sem ela, vale a senha de demonstração). */
  demoPassword?: string
  /** Só na demonstração: saiu uma nova versão dos termos e a pessoa ainda não a aceitou. */
  termsAcceptanceRequired?: boolean
  roles: Role[]
  status: UserStatus
  statusReason?: string
  createdAt: string
  /** Motorista de frota que trabalha com carro próprio: recebe da frota, no IBAN que a frota valida. */
  ownCar?: boolean
  monthlyAmount?: number | null
  iban?: string | null
  ibanProofName?: string | null
  ibanStatus?: 'PENDING' | 'VALIDATED' | 'REJECTED' | null
  ibanNote?: string
  /** Equipa da Via Media: o cargo e, se foram ajustadas só para a pessoa, as permissões dela. */
  teamRoleId?: string
  perms?: Perms | null
  /** Só na demonstração (T-01.01): o segundo fator e as preferências de notificação que se podem desligar. */
  mfaEnabled?: boolean
  notifyNewCampaigns?: boolean
  notifyMarketing?: boolean
}

export interface CurrentUser {
  id: string
  name: string
  email: string
  orgId: string
  orgName: string
  orgType: OrgType
  roles: Role[]
  approval: AccountApproval
  /** O motivo, só quando a Via Media recusou a conta. */
  approvalNote?: string | null
  directBrand: boolean
  whiteLabel: WhiteLabel | null
  /** Conta bloqueada: entra só para ver o histórico, os pagamentos pendentes e recorrer. */
  status: UserStatus
  statusReason?: string | null
  /** Saiu uma nova versão dos termos de uso ou da política de privacidade: tem de a aceitar antes de continuar. */
  termsAcceptanceRequired?: boolean
  /** Equipa da Via Media: o que pode ver e gerir em cada área, e o nome do cargo. */
  perms?: Perms
  teamRole?: string
  /** Telefone com o indicativo (ex.: `+351912345678`). */
  phone?: string | null
}

/** O meu perfil (T-01.01): o nome e o telefone. O e-mail muda no Keycloak; o NIF e o IBAN não mudam aqui. */
export interface ContactInput {
  name: string
  phone: string
}

/** Segundo fator (GET/PUT /api/v1/me/security/mfa). `required`: o login pede-o (ligado ou equipa da Via Media). */
export interface MfaStatus {
  enabled: boolean
  required: boolean
  /** A aplicação autenticadora já está configurada no Keycloak. */
  configured: boolean
  /** Ligado, mas falta configurar a aplicação autenticadora no próximo login. */
  pendingSetup: boolean
  verifiedInCurrentSession: boolean
  changedAt: string | null
}

export type NotificationTopic = 'NEW_CAMPAIGNS' | 'MARKETING' | 'CONFIRMATIONS' | 'PAYMENTS' | 'ALERTS' | 'BLOCKS'

/** Um tipo de aviso: `optional` diz se a pessoa o pode desligar (os outros estão sempre ligados). */
export interface NotificationPreference {
  code: NotificationTopic
  label: string
  description: string
  optional: boolean
  enabled: boolean
}

/** Os dois avisos que se podem desligar; o PUT envia sempre os dois. */
export interface NotificationPreferencesInput {
  newCampaigns: boolean
  marketing: boolean
}

/** Resposta do login com e-mail e senha: entra logo, ou pede o código (agência e Via Media). */
export type PasswordLoginResult =
  | { step: 'DONE'; user: CurrentUser }
  | { step: 'CODE'; ticket: string; sentTo: string; /** Só na demonstração: o código que seguiria por e-mail. */ demoCode?: string }

export interface Persona {
  userId: string
  name: string
  email: string
  orgName: string
  role: Role
  description: string
}

export type VehicleStatus = 'PENDING_DOCS' | 'ACTIVE' | 'SUSPENDED'

export interface Vehicle {
  id: string
  ownerOrgId: string
  plate: string
  brand: string
  model: string
  year: number
  bodyType: string
  /** Atribuídas pela lista da Uber, conforme marca, modelo e ano: um carro pode fazer várias. */
  categories: Category[]
  district: string
  municipality: string
  status: VehicleStatus
  driverId: string | null
  driverName?: string | null
  createdAt: string
  version: number
}

export type VehicleInput = Pick<Vehicle, 'plate' | 'brand' | 'model' | 'year' | 'bodyType' | 'district' | 'municipality'> & {
  certificateFrontName: string
  certificateBackName: string
}

/** Um carro registado na plataforma, visto pela Via Media: de quem é, quem o conduz, os documentos e a campanha em que está. */
export interface AdminVehicleRow {
  id: string
  plate: string
  brand: string
  model: string
  year: number
  categories: Category[]
  district: string
  municipality: string
  status: VehicleStatus
  orgId: string
  orgName: string
  orgType: OrgType
  driverName: string | null
  docs: { total: number; approved: number; toReview: number; rejected: number }
  /** A campanha em que o carro está agora (vazia: está livre). */
  campaign: { id: string; title: string; status: CampaignVehicleStatus } | null
  createdAt: string
}

/** Marca ou modelo que não está na lista: a administração inclui com as categorias certas. */
export interface VehicleRequest {
  id: string
  orgId: string
  orgName: string
  requestedBy: string
  brand: string
  model: string
  /** Pedidos antigos traziam o ano; agora só a marca e o modelo. */
  year: number | null
  note: string
  status: 'PENDING' | 'ADDED' | 'REJECTED'
  categories: Category[]
  resolution?: string
  createdAt: string
}

/** Modelo da lista (da Uber ou incluído pela administração): as categorias que faz. A idade do carro é uma regra à parte. */
export interface CatalogExtra {
  brand: string
  model: string
  categories: UberCategory[]
}

export interface VehicleCatalogInfo {
  updatedAt: string
  extra: CatalogExtra[]
}

/** Repasse da frota a um motorista (carro próprio ou independente associado), por campanha e por mês. */
export interface DriverPayment {
  key: string
  driverId: string
  driverName: string
  campaignId: string
  campaignTitle: string
  month: string
  /** O valor da campanha (igual para todos); num mês já pago, o valor com que foi pago. Vazio: por indicar. */
  amount: number | null
  paidAt: string | null
  /** Problema reportado pelo motorista depois de a frota marcar o mês como pago. */
  issue?: PaymentIssue | null
}

/** Quem a frota paga numa campanha: o motorista dela com carro próprio, ou o independente associado que entrou pela frota. */
export interface RepasseDriver {
  id: string
  name: string
  kind: 'OWN_CAR' | 'INDEPENDENT'
  plate: string
  status: CampaignVehicleStatus
}

/** Repasses de uma campanha: um valor por mês igual para todos os motoristas, e os meses de cada um. */
export interface CampaignDriverPayouts {
  campaignId: string
  campaignTitle: string
  startsOn: string
  endsOn: string
  rate: number | null
  drivers: RepasseDriver[]
  items: DriverPayment[]
  /** Campanha terminada e todos os repasses pagos. */
  done: boolean
}

/** Uma linha da lista de repasses: a campanha, quem a frota paga nela e quanto falta pagar. */
export interface RepasseCampaign {
  campaignId: string
  campaignTitle: string
  startsOn: string
  endsOn: string
  rate: number | null
  drivers: string[]
  months: number
  paid: number
  toPay: number
  /** O total já pago aos motoristas nesta campanha. */
  paidTotal: number
  /** Campanha terminada e todos os repasses pagos. */
  done: boolean
}

export type SignupType = 'AGENCY' | 'FLEET' | 'INDEPENDENT' | 'INSTALLER'

export interface SignupInput extends DriverProfile {
  type: SignupType
  companyName: string
  companyEmail: string
  address: string
  postalCode: string
  directBrand: boolean
  /** Empresa de publicidade: o plano escolhido. */
  planId?: string
  vatRegime?: VatRegime
  iban: string
  ibanProofName: string
  vehicle: VehicleInput
  /** Pelo menos 10 caracteres, com letras e números. */
  password: string
  /** O id do funil (`POST /signup/track`), para o dar como concluído. */
  trackId?: string
}

/** Tipos de conta do cadastro público de empresa (T-00.02). A marca direta é uma agência com `directBrand`. */
export type CompanySignupType = 'AGENCY' | 'FLEET'

/**
 * Pedido de `POST /signup` (T-00.02): os dados da empresa e do responsável. A API nunca recebe a senha:
 * o responsável define-a no link do e-mail de ativação. O IBAN e os documentos enviam-se depois de entrar.
 */
export interface CompanySignupInput {
  type: CompanySignupType
  /** Só na agência: marca com contrato direto, que lança as próprias campanhas. */
  directBrand: boolean
  companyName: string
  nif: string
  companyEmail: string
  address: string
  /** Formato 1234-567. */
  postalCode: string
  district: string
  municipality: string
  /** Nome, e-mail (o login) e telefone do responsável. */
  name: string
  email: string
  phone: string
  /** Só na agência (e na marca direta): o plano escolhido. */
  planId?: string
  /** Termos de uso e política de privacidade: a API grava a versão em vigor e a data e hora. */
  acceptedTerms: boolean
  /** O id do funil (`POST /signup/track`), para o dar como concluído. */
  trackId?: string
  /** Token do anti-bot (Cloudflare Turnstile), quando está ligado. */
  captchaToken?: string
}

/** Resposta 201 de `POST /signup`: a conta fica à espera da validação da Via Media. */
export interface CompanySignupResult {
  organizationId: string
  approval: 'PENDING'
  /** E-mail para onde seguiu o link de ativação (confirmar o e-mail e definir a senha). */
  activationEmail: string
}

/** Modelo da lista de `GET /vehicle-catalog`, com as categorias de campanha que faz (vazia num modelo incluído sem categorias). */
export interface CatalogModelEntry {
  model: string
  categories: Category[]
}

/** Marca da lista de `GET /vehicle-catalog` (lista pública da Uber, mais os modelos que a Via Media incluir), por ordem alfabética. */
export interface CatalogBrand {
  brand: string
  models: CatalogModelEntry[]
}

/** Tipo de carroçaria de `GET /vehicle-catalog/body-types`: envia-se o `code` e mostra-se o `label`. */
export interface BodyTypeOption {
  code: string
  label: string
}

/** O primeiro veículo no cadastro do motorista independente (T-00.03). Os ficheiros enviam-se depois de entrar. */
export interface IndependentVehicleInput {
  /** `AA-12-BC`, com ou sem hífenes; única na plataforma. */
  plate: string
  brand: string
  model: string
  /** Ano de fabrico: não pode ser no futuro e o carro tem até 8 anos. */
  manufactureYear: number
  /** Um `code` de `GET /vehicle-catalog/body-types`. */
  bodyType: string
  district: string
  municipality: string
  /** Zona onde o carro anda normalmente (opcional). */
  habitualZone?: string
  /** Só com marca ou modelo fora da lista: observação para o pedido de inclusão (opcional). */
  modelRequestNote?: string
}

/**
 * Pedido de `POST /signup/independent` (T-00.03): o motorista, o IBAN e o primeiro veículo. A API não recebe senha
 * (define-se no e-mail de ativação) nem ficheiros: o comprovativo do IBAN, o Cartão de Cidadão e o certificado de
 * matrícula enviam-se depois de entrar.
 */
export interface IndependentSignupInput {
  name: string
  email: string
  phone: string
  /** NIF pessoal (começa por 1, 2 ou 3): o de uma empresa é recusado. */
  nif: string
  vatRegime: VatRegime
  iban: string
  vehicle: IndependentVehicleInput
  acceptedTerms: boolean
  trackId?: string
  captchaToken?: string
}

/** Resposta 201 de `POST /signup/independent`: a conta, o IBAN e o veículo ficam à espera da validação da Via Media. */
export interface IndependentSignupResult {
  organizationId: string
  approval: 'PENDING'
  activationEmail: string
  vehicleId: string
  /** Só quando a marca ou o modelo não estavam na lista: o pedido de inclusão que nasceu com o cadastro. */
  modelRequestId: string | null
}

/**
 * Documento a enviar (`POST /documents`); os ficheiros já seguiram com `uploadFile`. O verso é obrigatório no Cartão de
 * Cidadão e no certificado de matrícula.
 */
export type DocumentSubmission =
  | { kind: 'CITIZEN_CARD'; frontFileId: string; backFileId: string }
  | { kind: 'VEHICLE_REGISTRATION'; vehicleId: string; frontFileId: string; backFileId: string }
  | { kind: 'COMPANY_CERTIFICATE' | 'MANAGER_ID'; frontFileId: string; backFileId?: string }

export type AccountDocumentKind = DocumentSubmission['kind']

export interface SubmittedDocument {
  id: string
  kind: AccountDocumentKind
  ownerType: PlatformDocument['ownerType']
  ownerId: string
  status: 'UPLOADED'
}

/** Documento da conta (GET /documents): do mais recente para o mais antigo; o primeiro de cada tipo é o atual. */
export interface AccountDocument {
  id: string
  kind: AccountDocumentKind
  ownerType: PlatformDocument['ownerType']
  ownerId: string
  status: DocumentStatus
  /** O motivo, só quando recusado. */
  reviewNote: string | null
  frontFileId: string
  frontFileName: string
  backFileId: string | null
  backFileName: string | null
  submittedAt: string
}

/** O que uma conta ainda tem de enviar para a Via Media a poder validar (T-00.05). */
export type AccountRequirementCode = 'IBAN' | 'IBAN_PROOF' | 'CITIZEN_CARD' | 'COMPANY_CERTIFICATE' | 'MANAGER_ID' | 'VEHICLE_REGISTRATION'

export interface AccountRequirement {
  code: AccountRequirementCode
  label: string
  /** A instrução a mostrar. */
  description: string
  /** Só no certificado de matrícula: o veículo a que se refere. */
  vehicleId: string | null
  plate: string | null
  /** Preenchido quando a Via Media recusou o último envio: o motivo. */
  rejectionNote: string | null
}

/** GET /me/account-status: a decisão da Via Media, o motivo (só na conta recusada) e o que falta enviar. */
export interface AccountStatus {
  approval: AccountApproval
  approvalNote: string | null
  pending: AccountRequirement[]
}

/** Contas que a administração cria: a equipa da Via Media e as empresas fechadas pelo comercial. */
export type AccountInviteKind = 'TEAM' | 'AGENCY' | 'DIRECT_BRAND' | 'FLEET' | 'INSTALLER'

export interface AccountInviteInput {
  kind: AccountInviteKind
  /** Só na equipa: os acessos da pessoa na administração (vêm do cargo e das permissões). */
  roles: Role[]
  teamRoleId?: string
  /** Permissões ajustadas só para esta pessoa (sem elas, valem as do cargo). */
  perms?: Perms | null
  companyName: string
  nif: string
  name: string
  email: string
  phone: string
}

/** A pessoa ativa a conta pelo link que segue por e-mail: define a senha e completa os dados. */
export interface AccountInvite extends AccountInviteInput {
  id: string
  /** Instalador cadastrado por uma empresa de publicidade: fica ligado a ela ao ativar. */
  agencyOrgId?: string
  link: string
  expiresAt: string
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'CANCELLED'
  createdById: string
  createdByName: string
  createdAt: string
}

/** Instalador ligado à agência, como a API o devolve (AgencyInstallerDto): `users` são os nomes das pessoas com conta. */
export interface AgencyInstaller {
  id: string
  name: string
  nif: string
  email: string | null
  managerName: string | null
  managerPhone: string | null
  approval: AccountApproval
  users: string[]
}

/** Convite de instalador por aceitar (InstallerInviteDto): o link não vem aqui, só na resposta ao registo. */
export interface InstallerInvite {
  id: string
  companyName: string
  nif: string
  name: string
  email: string
  phone: string
  expiresAt: string
  createdByName: string
  createdAt: string
}

/** Registo de um instalador: se já tem conta na Via Media, basta o NIF. */
export interface InstallerInput {
  nif: string
  companyName?: string
  name?: string
  email?: string
  phone?: string
}

/** Resposta ao registo: o instalador ligado, ou o convite com o caminho de ativação (`/ativar/{token}`), que só vem aqui. */
export interface InstallerRegistration {
  linked: AgencyInstaller | null
  invite: InstallerInvite | null
  activationPath: string | null
}

/**
 * O que a pessoa completa ao ativar (`POST /account-invites/{token}/accept`): o e-mail, o NIF e o nome da empresa
 * vêm do convite. Na equipa da Via Media (`TEAM`) só vão o nome e o telefone.
 */
export interface AccountActivationInput {
  name: string
  phone: string
  companyEmail?: string
  address?: string
  postalCode?: string
  district?: string
  municipality?: string
}

/**
 * Resposta 201 de aceitar um convite (frota ou ativação de conta): não abre sessão. A pessoa define a senha pelo
 * link enviado para `activationEmail` e só depois entra.
 */
export interface InvitationAcceptResult {
  organizationId: string
  approval: 'APPROVED'
  activationEmail: string
}

export type DocumentKind = 'CERTIFICADO_MATRICULA' | 'CARTAO_CIDADAO' | 'CERTIDAO_PERMANENTE' | 'ID_GERENTE'

export type DocumentStatus = 'UPLOADED' | 'VERIFYING' | 'APPROVED' | 'REJECTED' | 'MANUAL_REVIEW'

export interface DocumentCheck {
  provider: string
  score: number
  signals: string[]
  checkedAt: string
}

export interface PlatformDocument {
  id: string
  ownerType: 'VEHICLE' | 'USER' | 'ORGANIZATION'
  ownerId: string
  ownerLabel: string
  orgId: string
  kind: DocumentKind
  fileName: string
  /** Documentos com duas faces (certificado de matrícula, cartão de cidadão): o ficheiro do verso. */
  backFileName?: string
  /** O ficheiro guardado no navegador de quem o enviou (demonstração sem servidor de ficheiros). */
  fileId?: string | null
  backFileId?: string | null
  status: DocumentStatus
  check: DocumentCheck | null
  reviewNote?: string
  uploadedAt: string
}

export interface Invitation {
  id: string
  fleetOrgId: string
  /** E-mail para onde o link seguiu; vazio quando a frota só copiou o link. */
  contact: string
  link: string
  expiresAt: string
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED'
  createdAt: string
}

/** Quilometragem das participações já feitas, por zona de origem do veículo. */
export interface InventoryKmRow {
  district: string
  municipality: string
  category: Category
  km: number
  participations: number
}

export interface InventoryRow {
  district: string
  municipality: string
  category: Category
  count: number
}

/**
 * Os locais onde vai a publicidade; uma campanha pode ter vários (por exemplo portas e tejadilho).
 * FULL_WRAP fica só para campanhas antigas.
 */
export type ApplicationType = 'FRONT_DOORS' | 'REAR_DOORS' | 'FRONT_FENDERS' | 'ROOF' | 'WINDSHIELD' | 'REAR_WINDOW' | 'INTERIOR' | 'FULL_WRAP'
export type VinylSize = 'SMALL' | 'MEDIUM' | 'LARGE'

export type CampaignAudience = 'ALL' | 'FLEETS' | 'INDEPENDENTS'

export type CampaignStatus = 'DRAFT' | 'PUBLISHED' | 'OPEN' | 'FILLED' | 'INSTALLING' | 'ACTIVE' | 'REMOVING' | 'COMPLETED' | 'CANCELLED'

/** Linha da lista de campanhas da agência (GET /campaigns, T-02.01): marca, título, datas, estado e vagas. */
export interface CampaignSummary {
  id: string
  advertiserOrgId: string | null
  advertiserName: string
  title: string
  logoUrl: string | null
  brandColor: string | null
  startsOn: string
  endsOn: string
  status: CampaignStatus
  vehiclesRequired: number
  /** Vagas reservadas. */
  vehiclesConfirmed: number
  /** Valor por mês em cada veículo, sem IVA. */
  monthlyAmount: number
  createdAt: string
  publishedAt: string | null
}

export interface PricingQuoteInput {
  /** O valor por mês que a empresa de publicidade indicou; sem ele, usa a sugestão do cálculo. */
  monthlyAmount?: number | null
  categories: Category[]
  districts: string[]
  startsOn: string
  endsOn: string
  applicationTypes: ApplicationType[]
  vinylSize: VinylSize
  vehiclesRequired: number
}

export interface PricingQuote {
  /** Sugestão do cálculo por carro e por mês. */
  suggestedMonthly: number
  monthlyAmount: number
  amountPerVehicle: number
  months: number
  breakdown: { category: Category; perVehicle: number }[]
  factors: { label: string; value: string }[]
  participantsTotal: number
  platformFee: number
  agencyTotal: number
}

export interface PlaceAndTime {
  date: string
  time: string
  location: string
}

export interface ContractSnapshot {
  version: number
  terms: Record<string, unknown>
  sha256: string
  frozenAt: string
}

/** Política da empresa responsável pela instalação para áreas com dano visível. */
export type DamagePolicy = 'DO_NOT_APPLY' | 'INSTALLER_DECIDES'

export type ZoneScope = 'NATIONAL' | 'DISTRICT' | 'MUNICIPALITY'

/** Todo o país (sem distrito), um distrito inteiro (sem concelho) ou um concelho, com os carros pedidos nesse local. */
export interface CampaignZone {
  scope: ZoneScope
  district: string | null
  municipality: string | null
  vehicles: number
  /** Distrito inteiro: os concelhos que ficam de fora. */
  excluded?: string[]
}

/** Quem paga os participantes: a Via Media, ou a própria empresa de publicidade. */
export type PaymentResponsibility = 'VIA_MEDIA' | 'AGENCY'

/** Quando se paga: uma vez, numa data, ou todos os meses, num dia fixo. */
export type PaymentPlan = { kind: 'SINGLE'; date: string; day?: null } | { kind: 'MONTHLY'; day: number; date?: null }

export interface Campaign {
  id: string
  agencyOrgId: string
  /** O plano em vigor quando a campanha foi publicada: o preço por carro fica congelado. */
  planName?: string
  planFeePerVehicle?: number
  /** false: o plano não tem as funções de no-show, e os carros não passam pela confirmação de 72h. */
  noShowChecks?: boolean
  agencyName: string
  /** Marca que acompanha a campanha na sua área própria; null quando a própria marca lança a campanha. */
  advertiserOrgId: string | null
  advertiserName: string
  logoUrl: string | null
  /** O ficheiro do logótipo; só vem para a empresa de publicidade. */
  logoFileId?: string | null
  title: string
  /** Valor por carro e por mês, sem IVA: é o que o participante recebe. */
  monthlyAmount: number
  /** Valor por carro na campanha inteira, sem IVA. */
  amountPerVehicle: number
  paymentPlan: PaymentPlan
  startsOn: string
  endsOn: string
  vehiclesRequired: number
  vehiclesConfirmed: number
  categories: Category[]
  districts: string[]
  zones: CampaignZone[]
  targetZone: string
  applicationTypes: ApplicationType[]
  /** No interior do veículo: o que vai lá dentro (tablets, QR Codes, autocolantes...). */
  interiorItems?: string[]
  vinylSize: VinylSize
  minDailyKm: number | null
  installation: PlaceAndTime
  /** Opcional: nem todas as campanhas têm a remoção agendada na plataforma. */
  removal: PlaceAndTime | null
  removalByInstaller: boolean
  removalConditions: string
  claimDays: number | null
  /** Vem do pacote de serviços da empresa de publicidade. */
  paymentBy: PaymentResponsibility
  /** As inscrições fecham 24 h antes da instalação: a campanha segue com os carros que tiver. */
  enrollmentClosed?: boolean
  /** Quem pode participar: frotas e independentes, só frotas ou só independentes. Vazio nas campanhas antigas: todos. */
  audience?: CampaignAudience
  conditions: string
  /** Regras da campanha que o instalador confere antes de aplicar o vinil. */
  installRules: string[]
  damagePolicy: DamagePolicy
  brandColor: string
  status: CampaignStatus
  snapshot: ContractSnapshot | null
  quote: PricingQuote | null
  createdAt: string
  publishedAt: string | null
  filledAt: string | null
  /** Quando o instalador deu baixa no último veículo. */
  startedAt: string | null
  completedAt: string | null
  version: number
}

/**
 * Campanha como a API a devolve à empresa de publicidade dona dela (T-02.02). Os distritos e a zona por extenso tiram-se
 * das `zones`; a cor da marca e as datas de cada fase não vêm neste pedido.
 */
export type CampaignDetail = Omit<
  Campaign,
  'districts' | 'targetZone' | 'brandColor' | 'filledAt' | 'startedAt' | 'completedAt' | 'conditions' | 'removalConditions' | 'planName' | 'planFeePerVehicle'
> & {
  logoFileId: string | null
  conditions: string | null
  removalConditions: string | null
  /** null até publicar. */
  planName: string | null
  planFeePerVehicle: number | null
}

/**
 * Formulário da campanha (`POST /campaigns` e `PUT /campaigns/{id}`). O que não vai no pedido (condições da remoção,
 * prazo de reclamação e política de danos) fica com os padrões da empresa. O logótipo vai pelo id do ficheiro enviado;
 * sem ele, vale o da marca.
 */
export type CampaignInput = Pick<
  Campaign,
  | 'advertiserOrgId'
  | 'title'
  | 'monthlyAmount'
  | 'paymentPlan'
  | 'startsOn'
  | 'endsOn'
  | 'zones'
  | 'categories'
  | 'audience'
  | 'applicationTypes'
  | 'interiorItems'
  | 'vinylSize'
  | 'minDailyKm'
  | 'installation'
  | 'removal'
  | 'removalByInstaller'
  | 'installRules'
> & { logoFileId: string | null; conditions: string | null }

export type OfferStatus = 'PLEDGED' | 'ACCEPTED' | 'VEHICLES_ASSIGNED' | 'EXPIRED' | 'WITHDRAWN'

/** Aceitação eletrónica dos termos: guarda exatamente o que foi aceite, por quem e quando. */
export interface TermsAcceptance {
  snapshotSha256: string
  snapshotVersion: number
  ip: string
  userAgent: string
  acceptedAt: string
  acceptedBy: string
}

export interface Offer {
  id: string
  campaignId: string
  orgId: string
  orgName: string
  vehiclesOffered: number
  status: OfferStatus
  acceptance: TermsAcceptance | null
  createdAt: string
}

export type CampaignVehicleStatus =
  | 'RESERVED'
  | 'AWAITING_CONFIRMATION'
  | 'CONFIRMED'
  | 'FINAL_CONFIRMED'
  | 'INSTALLED'
  | 'ACTIVE'
  | 'REMOVED'
  | 'COMPLETED'
  // desvios
  | 'RELEASED'
  | 'NO_SHOW'
  | 'REJECTED_DAMAGE'
  | 'INCIDENT'

export type ConfirmationAnswer = 'ACCEPTED' | 'DECLINED' | 'NO_RESPONSE'

export interface ConfirmationRecord {
  sentAt: string | null
  answeredAt: string | null
  answer: ConfirmationAnswer | null
}

export type PhotoKind = 'PRE_INSTALL' | 'POST_INSTALL' | 'DAMAGE' | 'PRE_REMOVAL' | 'POST_REMOVAL'
export type PhotoAngle = 'FRENTE' | 'TRASEIRA' | 'LATERAL_ESQ' | 'LATERAL_DIR' | 'DETALHE'

export interface Photo {
  id: string
  campaignVehicleId: string
  kind: PhotoKind
  angle: PhotoAngle
  url: string
  sha256: string
  capturedAt: string
  receivedAt: string
  gps: { lat: number; lng: number; accuracy: number } | null
  flagged: boolean
  flagReasons: string[]
  takenBy: string
}

/** Dano encontrado pelo instalador: cada um com descrição e foto. Só a empresa de publicidade vê. */
export interface DamageRecord {
  id: string
  note: string
  photoUrl: string
  at: string
  by: string
}

export interface CampaignVehicle {
  id: string
  campaignId: string
  campaignTitle: string
  offerId: string
  orgId: string
  orgName: string
  vehicleId: string
  plate: string
  /** A categoria em que o carro entra nesta campanha. */
  category: Category
  /** O local da campanha em que o carro ocupa vaga. */
  zone: string
  vehicleLabel: string
  driverId: string | null
  driverName: string | null
  status: CampaignVehicleStatus
  slot: PlaceAndTime
  t48: ConfirmationRecord
  t24: ConfirmationRecord
  /** Carro enviado por uma frota: fica confirmado quando o gestor o envia, sem a confirmação de 72 h. */
  byFleet?: boolean
  damages: DamageRecord[]
  damagePolicy?: DamagePolicy
  installedAt: string | null
  removedAt: string | null
  claimDeadline: string | null
  kmTotal: number
  substituteOf: string | null
  statusChangedAt: string
}

export interface CaptureNonce {
  nonce: string
  expiresAt: string
}

/** Pacote de prova de captura (seção 9.4): imagem + nonce + GPS + horário + SHA-256, assinado pelo dispositivo. */
export interface CapturePackage {
  angle: PhotoAngle
  imageDataUrl: string
  sha256: string
  nonce: string
  capturedAt: string
  gps: { lat: number; lng: number; accuracy: number } | null
  mockLocation: boolean
  signature: string
  publicKeyJwk: JsonWebKey
  platform: 'android' | 'ios' | 'web'
}

export interface InstallerJob {
  id: string
  type: 'INSTALL' | 'REMOVAL'
  campaignVehicle: CampaignVehicle
  campaign: Pick<
    Campaign,
    | 'id'
    | 'agencyOrgId'
    | 'agencyName'
    | 'title'
    | 'advertiserName'
    | 'applicationTypes'
    | 'interiorItems'
    | 'vinylSize'
    | 'brandColor'
    | 'logoUrl'
    | 'conditions'
    | 'installRules'
    | 'damagePolicy'
    | 'removalConditions'
    | 'claimDays'
  >
  scheduled: PlaceAndTime
  photos: Photo[]
  done: boolean
}

export type IncidentType = 'ACIDENTE' | 'DANO_VINIL' | 'SUBSTITUICAO' | 'IMOBILIZACAO' | 'AVARIA' | 'OUTRO'

export interface Incident {
  id: string
  campaignVehicleId: string
  plate: string
  campaignTitle: string
  reporterName: string
  type: IncidentType
  description: string
  status: 'OPEN' | 'RESOLVED'
  resolution?: string
  createdAt: string
}

export interface Withdrawal {
  id: string
  campaignVehicleId: string
  plate: string
  campaignTitle: string
  orgName: string
  userId: string
  userName: string
  reason: string
  attachmentName: string | null
  declaration: string | null
  /** WARNED: a Via Media enviou um alerta de suspensão. SUSPENDED só em registos antigos. */
  status: 'PENDING' | 'ACCEPTED' | 'WARNED' | 'SUSPENDED' | 'BLOCKED'
  decisionNote?: string
  createdAt: string
}

/** Alerta de risco de suspensão ou bloqueio definitivo enviado a uma pessoa, com o recurso dela. */
export type AccountAlertKind = 'WARNING' | 'BLOCK'

export interface AccountAppeal {
  text: string
  at: string
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED'
  answer?: string
  decidedAt?: string
  decidedBy?: string
}

export interface AccountAlert {
  id: string
  userId: string
  userName: string
  userEmail: string
  orgName: string
  orgType: OrgType
  kind: AccountAlertKind
  /** O motivo, curto (aparece nas listas). */
  reason: string
  /** A mensagem completa enviada, já com os dados preenchidos. */
  message: string
  /** Alerta: até quando a pessoa tem para corrigir. */
  deadline: string | null
  sentAt: string
  sentBy: string
  /** Quando a pessoa abriu o aviso: fica como prova de que o viu. */
  seenAt: string | null
  /** Alerta em vigor ou bloqueio ainda aplicado. */
  active: boolean
  /** Porque deixou de valer (retirado, recurso aceite, conta reativada). */
  closedNote?: string
  closedAt?: string
  appeal: AccountAppeal | null
}

export interface AccountAlertInput {
  userId: string
  kind: AccountAlertKind
  reason: string
  message: string
  deadline?: string | null
}

/** O que a pessoa com a conta bloqueada vê: o motivo, os avisos e o que ainda tem a receber. */
export interface BlockedAccountInfo {
  reason: string
  alerts: AccountAlert[]
  pendingPayments: { count: number; amount: number }
  history: { at: string; text: string }[]
}

export interface GpsPoint {
  lat: number
  lng: number
  recordedAt: string
  speedKmh: number | null
  accuracyM: number
  mock?: boolean
}

export interface TrackingStatus {
  consent: boolean
  trackingAllowed: boolean
  activeCampaignVehicleId: string | null
  activeCampaignTitle: string | null
  kmToday: number
  kmTotal: number
  lastBatchAt: string | null
  acceptedPoints: number
  rejectedPoints: number
  rejectedReasons: Record<string, number>
}

export interface CampaignDashboard {
  campaign: Campaign
  /** false: o plano não tem o rastreio por quilometragem; os km vêm a zero. */
  kmTracking?: boolean
  slots: Record<'contracted' | 'confirmed' | 'installed' | 'active' | 'pending' | 'noShows' | 'released', number>
  kmTotal: number
  kmByDay: { date: string; km: number }[]
  /** Quilometragem de cada carro, para a marca e para a empresa de publicidade. */
  kmByPlate: { plate: string; km: number; installedAt: string | null; photos: number }[]
  daysRemaining: number
  daysTotal: number
  events: { at: string; type: string; message: string }[]
  photos: Photo[]
  /** Só para a empresa de publicidade: contas que receberam a campanha e até onde foram. */
  participation?: Record<'notified' | 'offered' | 'accepted' | 'assigned', number>
  /** Só para a empresa de publicidade: carros sem resposta à confirmação e vagas por preencher. */
  confirmation?: { unconfirmed: string[]; openSlots: number }
  damages?: (DamageRecord & { plate: string })[]
  /** Só para a marca. */
  brandPayment?: BrandPayment | null
  /** Faturas-recibo e recibos verdes enviados nesta campanha. */
  receipts?: CampaignReceipt[]
}

export interface CampaignReceipt {
  payoutId: string
  beneficiaryName: string
  fileName: string
  fileId?: string | null
  amount: number
  uploadedAt: string
  status: PayoutStatus
}

/** Quem recebeu reporta um problema com um pagamento já pago (não recebeu, valor diferente…): quem pagou é avisado. */
export type PaymentIssueReason = 'NOT_RECEIVED' | 'WRONG_AMOUNT' | 'OTHER' | 'RECEIPT_REJECTED'

/** O pagamento com problema: ao participante, entre empresas, ou o repasse da frota a um motorista. */
export type IssueKind = 'PAYOUT' | 'RECEIVABLE' | 'REPASSE'

export interface PaymentIssue {
  /** O pagamento a que o problema pertence: abre a conversa em Problemas. */
  kind?: IssueKind
  targetId?: string
  reason: PaymentIssueReason
  note?: string
  at: string
  byName: string
  /** Quem reportou (ou a Via Media, quando lhe pediram ajuda) deu o problema por resolvido. */
  resolvedAt?: string | null
  resolvedBy?: string | null
  /** Um dos lados pediu ajuda à Via Media. */
  escalatedAt?: string | null
  escalatedBy?: string | null
  messages?: IssueMessage[]
  /** Quem abriu a conversa: quem recebe (problema com o pagamento) ou quem paga (recibo recusado). */
  openedBy?: IssueSide
  /** A nota de quem deu o problema por resolvido. */
  resolutionNote?: string | null
}

/** Quem escreve na conversa: quem reportou, quem pagou, ou a Via Media chamada a ajudar. */
export type IssueSide = 'REPORTER' | 'PAYER' | 'PLATFORM'
export type IssueStatus = 'OPEN' | 'ANSWERED' | 'ESCALATED' | 'RESOLVED'

export interface IssueMessage {
  id: string
  at: string
  byName: string
  side: IssueSide
  text: string
  /** Ficheiro anexado à mensagem (por exemplo, um extrato), guardado no navegador de quem o enviou. */
  attachmentName?: string
  fileId?: string | null
  /** Mensagem do sistema: pedido de ajuda à Via Media, recibo recusado ou reenviado, ou problema resolvido. */
  event?: 'ESCALATED' | 'RESOLVED' | 'REJECTED' | 'RESENT'
}

/** Uma linha de Problemas, como a API a devolve (PaymentIssueDto): o pagamento, os dois lados e o estado da conversa. */
export interface PaymentIssueRow {
  issueId: string
  kind: IssueKind
  /** O id do pagamento (no repasse, o registo do repasse ao motorista). */
  id: string
  campaignId: string
  campaignTitle: string
  title: string
  amount: number
  receiverName: string
  payerName: string
  me: IssueSide
  /** A Via Media já é um dos lados: não há pedido de ajuda. */
  platformIsParty: boolean
  status: IssueStatus
  /** O estado do pagamento (num recibo recusado: REJECTED até ser reenviado). */
  targetStatus: string
  reason: PaymentIssueReason
  note: string | null
  /** Quem abriu a conversa: quem recebe (problema com o pagamento) ou quem paga (recibo recusado). */
  openedBy: IssueSide
  openedByName: string
  openedAt: string
  escalatedAt: string | null
  escalatedByName: string | null
  resolvedAt: string | null
  resolvedByName: string | null
  resolutionNote: string | null
  lastAt: string
}

/** Mensagem da conversa de um problema (PaymentIssueMessageDto): o anexo vem só pelo id do ficheiro (RNF-08). */
export interface PaymentIssueMessage {
  id: string
  at: string
  byName: string
  side: IssueSide
  text: string
  fileId: string | null
  /** Mensagem do sistema: pedido de ajuda à Via Media, recibo recusado ou reenviado, ou problema resolvido. */
  event: IssueEvent | null
}

export type IssueEvent = 'ESCALATED' | 'RESOLVED' | 'REJECTED' | 'RESENT'

/** Filtros e página da lista de Problemas: só os resolvidos (`true`), só os por resolver (`false`) ou todos, e o tipo. */
export type PaymentIssueQuery = { resolved?: boolean; kind?: IssueKind; page?: number; size?: number }

/** Um problema aberto na conversa (PaymentIssueDetailDto): a linha e as mensagens, da mais antiga para a mais recente. */
export interface PaymentIssueDetail {
  issue: PaymentIssueRow
  messages: PaymentIssueMessage[]
}

/** O que a marca paga à empresa de publicidade: valor, data e dados preenchidos por ela. */
export interface BrandPayment {
  id: string
  campaignId: string
  campaignTitle: string
  amount: number
  dueOn: string
  status: ReceivableStatus
  paidAt: string | null
  /** O comprovativo da transferência que a marca anexou ao marcar como pago. */
  proofName: string | null
  issue: PaymentIssue | null
  agencyName: string
  agencyNif: string
  agencyAddress: string
  agencyEmail: string
  iban: string | null
}

export interface AgencyOverview {
  noShowRate: number
  avgFillHours: number | null
  activeVehicles: number
  kmTotal: number
}

/** Quem recebe numa campanha paga pela empresa: independente (um carro) ou frota (em conjunto). */
export interface DirectPayLine {
  orgId: string
  name: string
  type: OrgType
  iban: string | null
  vehicles: number
  amountPerMonth: number
  vatAmount: number
  /** A próxima prestação por pedir. Vazio: já pediu todas. */
  nextPaymentOn: string | null
  /** Pedido por tratar: o recibo enviado por quem recebe. */
  request: PayoutRequest | null
}

export interface AgencyPayments {
  toReceive: Receivable[]
  toPlatform: Receivable[]
  direct: { campaignId: string; title: string; lines: DirectPayLine[] }[]
  campaigns: PaymentCampaign[]
}

/** Uma campanha nos pagamentos. Concluída quando já não há nada a receber (ou a pagar) nela. */
export interface PaymentCampaign {
  campaignId: string
  title: string
  receiveDone: boolean
  payDone: boolean
  /** Quem paga os participantes nesta campanha, e o nome de quem paga. */
  paymentBy: PaymentResponsibility
  payerName: string
  agencyName: string
}

export interface VehiclePosition {
  ref: string
  plate: string
  kmTotal: number
  category: Category
  lat: number
  lng: number
  at: string
}

export interface CampaignReport {
  campaign: Campaign
  /** false: o plano não tem o rastreio por quilometragem; os km vêm a zero. */
  kmTracking?: boolean
  generatedAt: string
  vehicles: {
    ref: string
    plate: string
    category: Category
    installedAt: string | null
    removedAt: string | null
    km: number
    photos: Photo[]
  }[]
  kmTotal: number
}

export type PayoutStatus = 'REQUESTED' | 'AWAITING_INVOICE' | 'INVOICE_UPLOADED' | 'INVOICE_VALID' | 'APPROVED' | 'PAID' | 'REJECTED' | 'FAILED'

export interface FiscalDocument {
  docType: 'RECIBO_VERDE' | 'FATURA_RECIBO'
  fileName: string
  /** Na demonstração: o ficheiro carregado, guardado no navegador. Vazio nos dados de exemplo. */
  fileId?: string | null
  amount: number
  uploadedAt: string
}

export interface PayoutLine {
  campaignVehicleId: string
  plate: string
  driverName: string | null
  amount: number
}

export interface PayoutRequest {
  id: string
  beneficiaryOrgId: string
  beneficiaryName: string
  beneficiaryType: OrgType
  iban: string | null
  campaignId: string
  campaignTitle: string
  periodFrom: string
  periodTo: string
  /** Prestação do plano de pagamento (1, 2, …) e a data a partir da qual se pôde pedir. */
  installment: number
  dueOn: string
  /** Sem IVA. */
  amount: number
  vatAmount: number
  lines: PayoutLine[]
  status: PayoutStatus
  paidBy: PaymentResponsibility
  payerName: string
  invoice: FiscalDocument | null
  fundsReceived: boolean
  rejectionReason?: string
  batchId: string | null
  /** Incluído no último ficheiro de transferências (XML) que a empresa de publicidade gerou. */
  exportedAt?: string | null
  history: { at: string; status: PayoutStatus; by: string; note?: string }[]
  requestedAt: string
  paidAt: string | null
  /** Pago à parte, fora do XML (por exemplo, um recibo que chegou atrasado): o comprovativo da transferência. */
  paidProofName?: string | null
  /** Problema reportado por quem recebeu, depois de pago. */
  issue?: PaymentIssue | null
}

export interface PayoutEligibility {
  campaignId: string
  campaignTitle: string
  payerName: string
  eligible: boolean
  reasons: string[]
  /** A data a partir da qual pode carregar a próxima fatura-recibo. */
  nextAllowedAt: string | null
  installment: number | null
  installments: number
  estimatedAmount: number
  vatAmount: number
  lines: PayoutLine[]
}

export type ReceivableStatus = 'PENDING' | 'PAID' | 'OVERDUE'

/** Fluxo financeiro entre empresas: Marca → Agência → Via Media (registado, não processado pela plataforma). */
export interface Receivable {
  id: string
  campaignId: string
  campaignTitle: string
  leg: 'BRAND_TO_AGENCY' | 'AGENCY_TO_PLATFORM'
  /** Prestação do plano de pagamento a que este valor corresponde. */
  installment?: number
  fromName: string
  toName: string
  toIban: string | null
  amount: number
  dueOn: string
  status: ReceivableStatus
  paidAt: string | null
  proofName: string | null
  /** A empresa de publicidade marcou que pagou à Via Media; falta a Via Media confirmar o recebimento. */
  declaredPaidAt?: string | null
  /** O comprovativo que a empresa de publicidade anexou ao marcar como pago. */
  declaredProofName?: string | null
  /** Incluída no último ficheiro de transferências (XML) que a empresa de publicidade gerou. */
  exportedAt?: string | null
  /** Problema reportado por quem recebeu, depois de pago. */
  issue?: PaymentIssue | null
  /** Avisos enviados à marca: perto da data e no dia. */
  reminderSentAt?: string
  dueNoticeSentAt?: string
}

export interface PaymentBatch {
  id: string
  reference: string
  createdAt: string
  createdBy: string
  status: 'GENERATED' | 'EXPORTED' | 'PAID'
  /** Valor com IVA, o que segue na transferência. */
  items: { payoutId: string; beneficiaryName: string; iban: string; amount: number; campaignTitle: string }[]
  total: number
  exportedAt: string | null
  paidAt: string | null
  /** O comprovativo do banco das transferências do lote, anexado pela Via Media. */
  proofName?: string | null
}

/** Por onde passou o dinheiro: cada fluxo tem quem paga, quem recebe e quem anexa o comprovativo. */
export type ProofFlow = 'BRAND_TO_AGENCY' | 'AGENCY_TO_PLATFORM' | 'PLATFORM_BATCH' | 'PLATFORM_SINGLE' | 'AGENCY_TO_PARTICIPANT'

/** Um pagamento feito, com o comprovativo da transferência (ou a falta dele). */
export interface PaymentProof {
  id: string
  flow: ProofFlow
  /** O registo de origem: prestação, lote ou pagamento. */
  sourceId: string
  campaignIds: string[]
  campaignTitle: string
  installment: number | null
  fromName: string
  toName: string
  amount: number
  paidAt: string
  fileName: string | null
  /** Lote: quantas transferências leva. */
  items?: number
  reference?: string
}

export interface PricingRules {
  basePerMonth: Record<Category, number>
  cityFactor: Record<string, number>
  applicationFactor: Record<ApplicationType, number>
  sizeFactor: Record<VinylSize, number>
  durationDiscount: { minMonths: number; pct: number }[]
  platformFeePct: number
}

export interface AuditEntry {
  id: string
  seq: number
  at: string
  actor: string
  action: string
  resource: string
  before: unknown
  after: unknown
  ip: string
  traceId: string
  prevHash: string
  hash: string
}

export interface Notification {
  id: string
  at: string
  title: string
  body: string
  link: string | null
  read: boolean
}

/** A caixa de notificações (T-01.02): a página pedida e o total de não lidas, que é o número do sino. */
export interface NotificationInbox extends Page<Notification> {
  unread: number
}

/** Filtro da caixa: só as não lidas e a página (a começar em 0). */
export interface NotificationQuery {
  unreadOnly?: boolean
  page?: number
  size?: number
}

export interface AdminOverview {
  pendingAccounts: number
  vehicleRequests: number
  catalogUpdatedAt: string
  pendingIban: number
  pendingChanges: number
  pendingDocuments: number
  receiptsToCheck: number
  readyForBatch: number
  /** Prestações que a empresa de publicidade indica que pagou e a Via Media ainda não confirmou. */
  toConfirm: number
  openIncidents: number
  pendingWithdrawals: number
  toReceive: number
  toReceiveByCampaign: { title: string; amount: number; dueOn: string; status: ReceivableStatus }[]
  campaignsByStatus: Record<string, number>
  alerts: { level: 'warn' | 'error' | 'info'; message: string }[]
  /** Os números do topo do painel. */
  kpis: {
    /** Taxas de serviço das campanhas lançadas (não rascunho nem cancelada). */
    platformFee: number
    /** Já recebido das agências (prestações à Via Media pagas). */
    received: number
    overdue: number
    /** Recibos que a Via Media ainda paga (por conferir, conferidos ou prontos), com IVA. */
    toPay: number
    paidOut: number
    activeCampaigns: number
    vehiclesOnRoad: number
    openProblems: number
  }
  /** Os últimos 6 meses: o que as marcas pagaram e o que os participantes receberam, em toda a plataforma. */
  monthly: { month: string; brands: number; participants: number }[]
  /** Contas aprovadas por tipo. */
  accounts: { type: OrgType; count: number }[]
  /** O que aconteceu há pouco na plataforma: recibos, pagamentos, campanhas, incidentes e desistências. */
  recent: { at: string; actor: string; text: string; area: string }[]
  /** Só para quem vê Pagamentos: a receita e o dinheiro que entra e sai da Via Media. */
  finance?: FinanceInsights
  /** O funil dos registos, para todas as contas e por tipo. */
  funnel: Record<FunnelType | 'ALL', SignupFunnel>
}

export type FunnelType = 'FLEET' | 'INDEPENDENT' | 'AGENCY'

/** Um registo começado na página de cadastro: até onde chegou. */
export interface SignupTrack {
  id: string
  type: FunnelType
  startedAt: string
  /** STARTED: escolheu o tipo; ERROR: tentou enviar e havia erros (em errorGroup); DONE: conta criada. */
  lastStep: 'STARTED' | 'ERROR' | 'DONE'
  errorGroup?: string
  orgId?: string
  at: string
}

export interface SignupFunnel {
  stages: { label: string; count: number }[]
  /** Onde as pessoas pararam, do mais comum para o menos. */
  stoppedAt: { label: string; count: number }[]
}

export interface FinanceInsights {
  /** Taxas de serviço das campanhas lançadas: a receita contratada. */
  contracted: number
  /** A parte da taxa já recebida. */
  earned: number
  toEarn: number
  /** Tudo o que entrou das agências e tudo o que saiu para os participantes. */
  totalIn: number
  totalOut: number
  /** Receita ÷ entradas, em %. */
  margin: number | null
  avgFee: number
  monthly: { month: string; in: number; out: number; revenue: number }[]
  byCampaign: { title: string; fee: number; earned: number }[]
}

/** Conta nova à espera de validação: dados, responsável, documentos e veículo, para cruzar a informação. */
export interface AccountReview {
  org: Organization
  responsible: { name: string; email: string; phone: string; role: Role } | null
  documents: PlatformDocument[]
  vehicles: Vehicle[]
}

/** Valores da Via Media por campanha. */
export interface CampaignFinanceRow {
  campaignId: string
  title: string
  agencyName: string
  /** Quem lançou a campanha é uma marca com contrato direto (paga como se fosse a agência). */
  agencyIsBrand: boolean
  status: CampaignStatus
  paymentBy: PaymentResponsibility
  vehiclesConfirmed: number
  vehiclesRequired: number
  platformFee: number
  receivable: Receivable | null
}

export interface Job {
  id: string
  status: 'RUNNING' | 'DONE' | 'FAILED'
  result?: { created: number; errors: string[] }
}

/** O independente associado: o que uma frota lhe paga numa campanha em que entrou por ela. */
export interface FleetRepasse {
  campaignId: string
  campaignTitle: string
  fleetOrgId: string
  fleetName: string
  plate: string
  /** Valor por mês. Vazio: a frota ainda não o indicou. */
  rate: number | null
  /** Um por mês com o carro instalado: o valor e se a frota já pagou. */
  items: DriverPayment[]
  /** A campanha terminou e a frota pagou todos os meses. */
  done: boolean
}

export interface ClockState {
  now: string
  /** Na demonstração: quantos avanços do relógio se podem desfazer. */
  undo?: number
}

export interface ProblemDetail {
  type: string
  title: string
  status: number
  detail?: string
  code?: string
  /** Só nos erros 400: a mensagem de cada campo ou parâmetro inválido. */
  fields?: Record<string, string>
}

/** Página de uma lista paginada, como a API a devolve (PageResponse). */
export interface Page<T> {
  content: T[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

/** Visibilidade de um ficheiro no storage: privado (link assinado) ou público (logótipos). */
export type FileVisibility = 'PRIVATE' | 'PUBLIC'

/** Link assinado para enviar um ficheiro direto para o storage (POST /files/uploads). */
export interface UploadSlot {
  /** Id do ficheiro, já registado como pendente: é o que as outras telas enviam. */
  fileId: string
  objectKey: string
  visibility: FileVisibility
  method: 'PUT'
  url: string
  /** Cabeçalhos assinados: enviar exatamente estes no PUT. */
  headers: Record<string, string>
  expiresAt: string
}

/** Ficheiro na API (GET /files/{id}). A API confirma o conteúdo antes de responder: um ficheiro ainda não enviado dá 409. */
export interface UploadedFile {
  id: string
  status: 'READY'
  originalName: string
  contentType: string
  sizeBytes: number
  sha256: string
  visibility: FileVisibility
  /** Só nos ficheiros públicos; os privados leem-se por `fileDownloadUrl`. */
  publicUrl: string | null
  createdAt: string
}
