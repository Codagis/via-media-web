import { ApiError } from './client'

export interface ErrorMessage {
  title: string
  detail: string
}

const UNEXPECTED = 'Ocorreu um erro inesperado. Tente de novo dentro de momentos.'

/**
 * Mensagens em português de Portugal para cada `code` estável da API (Problem Details).
 * O `detail` daqui só é usado quando a API não manda o seu (que já vem em português e é mais concreto).
 */
export const ERROR_MESSAGES: Record<string, ErrorMessage> = {
  invalid_request: { title: 'Pedido inválido', detail: 'Há campos com valores inválidos. Corrija-os e tente de novo.' },
  domain_rule_violation: { title: 'Não foi possível concluir', detail: 'A operação não cumpre as regras da plataforma.' },
  not_found: { title: 'Não encontrado', detail: 'O que procura não existe ou já foi removido.' },
  conflict: { title: 'Alterado entretanto', detail: 'Os dados mudaram entretanto. Atualize a página e tente de novo.' },
  forbidden: { title: 'Sem permissão', detail: 'Não tem permissão para esta operação.' },
  method_not_allowed: { title: 'Operação não permitida', detail: 'Esta operação não está disponível.' },
  not_acceptable: { title: 'Formato não suportado', detail: 'O servidor não consegue responder neste formato.' },
  unsupported_media_type: { title: 'Formato não suportado', detail: 'O servidor não aceita o formato enviado.' },
  content_too_large: { title: 'Envio demasiado grande', detail: 'O envio excede o tamanho máximo permitido.' },
  internal_error: { title: 'Erro no servidor', detail: UNEXPECTED },
  service_unavailable: { title: 'Serviço indisponível', detail: 'O serviço está temporariamente indisponível. Tente de novo dentro de momentos.' },
  identity_provider_unavailable: { title: 'Login indisponível', detail: 'O serviço de login não respondeu. Tente de novo dentro de momentos.' },
  invalid_token: { title: 'Sessão terminada', detail: 'A sua sessão terminou. Entre novamente.' },
  account_not_provisioned: { title: 'Conta não encontrada', detail: 'Este acesso ainda não tem uma conta na Via Media.' },
  account_suspended: { title: 'Conta suspensa', detail: 'A sua conta está suspensa. Contacte a Via Media.' },
  account_blocked: { title: 'Conta bloqueada', detail: 'A sua conta está bloqueada: pode consultar o histórico e recorrer, mas não fazer alterações.' },
  mfa_required: { title: 'Falta o segundo fator', detail: 'Esta operação exige o código do aplicativo autenticador. Entre novamente.' },
  step_up_required: { title: 'Confirme a sua identidade', detail: 'Para esta operação, entre novamente com a palavra-passe e o código.' },
  network_error: { title: 'Sem ligação', detail: 'Não foi possível contactar o servidor. Verifique a ligação.' },
}

/** Quando a resposta não traz `code` (ex.: um proxy à frente da API respondeu), a mensagem vem do estado HTTP. */
const BY_STATUS: Record<number, ErrorMessage> = {
  400: ERROR_MESSAGES.invalid_request,
  401: ERROR_MESSAGES.invalid_token,
  403: ERROR_MESSAGES.forbidden,
  404: ERROR_MESSAGES.not_found,
  409: ERROR_MESSAGES.conflict,
  413: ERROR_MESSAGES.content_too_large,
  422: ERROR_MESSAGES.domain_rule_violation,
  429: { title: 'Demasiados pedidos', detail: 'Fez demasiados pedidos seguidos. Aguarde um pouco e tente de novo.' },
  502: ERROR_MESSAGES.service_unavailable,
  503: ERROR_MESSAGES.service_unavailable,
  504: ERROR_MESSAGES.service_unavailable,
}

/** Título e texto a mostrar para um erro (toast, caixa de erro). */
export function errorMessage(error: unknown): ErrorMessage {
  if (!(error instanceof ApiError)) return { title: 'Erro', detail: error instanceof Error && error.message ? error.message : UNEXPECTED }
  const p = error.problem
  const known = p.code ? ERROR_MESSAGES[p.code] : undefined
  if (known) return { title: known.title, detail: p.detail || known.detail }
  // Código próprio de uma operação (ex.: no modo de demonstração): a resposta já traz o texto em português.
  if (p.code) return { title: p.title, detail: p.detail || p.title }
  return BY_STATUS[p.status] ?? (p.status >= 500 ? ERROR_MESSAGES.internal_error : { title: 'Erro', detail: UNEXPECTED })
}
