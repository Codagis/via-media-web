import type { ContactInput, CurrentUser, MfaStatus, NotificationPreference, NotificationPreferencesInput, NotificationTopic, Role } from '@/shared/api/types'
import { phoneParts, phoneProblem } from './fields'
import { ROLE } from './format'

/** O meu perfil (T-01.01): as mesmas regras da API, para avisar no campo antes de enviar. */
export const NAME_MAX = 150

/** A equipa da Via Media: o segundo fator é obrigatório e a conta só é encerrada pela administração. */
const PLATFORM_ROLES: Role[] = ['PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE']

/** Os erros de cada campo do contacto (vazio quando está tudo certo), com as mensagens da API. */
export function contactProblems(contact: ContactInput): Partial<Record<keyof ContactInput, string>> {
  const errors: Partial<Record<keyof ContactInput, string>> = {}
  const name = contact.name.trim()
  if (!name) errors.name = 'Indique o nome.'
  else if (name.length > NAME_MAX) errors.name = `O nome tem no máximo ${NAME_MAX} caracteres.`
  const phone = phoneProblem(contact.phone)
  if (phone) errors.phone = phone
  return errors
}

export const isPlatformTeam = (me: Pick<CurrentUser, 'roles'>) => me.roles.some((r) => PLATFORM_ROLES.includes(r))

/** Encerrar a conta: a equipa da Via Media não o faz aqui (a API responde 422). */
export const canCloseAccount = (me: Pick<CurrentUser, 'roles'>) => !isPlatformTeam(me)

/** A equipa da Via Media tem sempre o segundo fator (critério 3). O `required` da API diz só que o login o pede. */
export const isMfaMandatory = (me: Pick<CurrentUser, 'roles'>) => isPlatformTeam(me)

/** O interruptor de desligar só aparece a quem o tem ligado e o pode desligar. */
export const canSwitchOffMfa = (me: Pick<CurrentUser, 'roles'>, mfa: MfaStatus) => mfa.enabled && !isMfaMandatory(me)

export type MfaState = 'ON' | 'SETUP' | 'OFF'

/** Ligado, ligado mas à espera de configurar a aplicação autenticadora, ou desligado. */
export const mfaState = (mfa: MfaStatus): MfaState => (!mfa.enabled ? 'OFF' : mfa.pendingSetup || !mfa.configured ? 'SETUP' : 'ON')

const OPTIONAL_TOPICS: Record<keyof NotificationPreferencesInput, NotificationTopic> = { newCampaigns: 'NEW_CAMPAIGNS', marketing: 'MARKETING' }

/** O pedido do PUT, com os dois avisos que se podem desligar, depois de mudar um deles. */
export function preferencesWith(list: NotificationPreference[], topic: NotificationTopic, enabled: boolean): NotificationPreferencesInput {
  const value = (code: NotificationTopic) => (code === topic ? enabled : (list.find((p) => p.code === code)?.enabled ?? true))
  return { newCampaigns: value(OPTIONAL_TOPICS.newCampaigns), marketing: value(OPTIONAL_TOPICS.marketing) }
}

/** O telefone como a API o guarda (`+351912345678`), com o indicativo separado para ler melhor. */
export function phoneLabel(phone: string | null | undefined) {
  if (!phone) return null
  const { code, national } = phoneParts(phone)
  return `+${code} ${national}`
}

/** Os níveis de acesso da pessoa, sem repetir (a agência tem dois papéis com o mesmo nome). */
export const accessLevels = (me: Pick<CurrentUser, 'roles'>) => [...new Set(me.roles.map((r) => ROLE[r]))].join(', ')
