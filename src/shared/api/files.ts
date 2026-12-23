import { rememberUpload } from '@/shared/lib/fileStore'
import { API_MODE, ApiError, uploadToStorage } from './client'
import { endpoints } from './endpoints'

/** As mesmas regras da API (RNF-08): PDF, JPG, PNG e HEIC, até 20 MB. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024

const TYPE_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  heif: 'image/heic',
}

/** Tipo do ficheiro pela extensão (o browser deixa o tipo vazio em ficheiros HEIC). `null` = formato não aceite. */
export function contentTypeOf(fileName: string) {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? ''
  return fileName.includes('.') ? (TYPE_BY_EXTENSION[extension] ?? null) : null
}

/** O motivo para recusar o ficheiro antes de o enviar, ou `null` se pode seguir. */
export function fileProblem(file: Pick<File, 'name' | 'size'>) {
  if (!contentTypeOf(file.name)) return 'Formato não aceite. Envie PDF, JPG, PNG ou HEIC.'
  if (file.size === 0) return 'O ficheiro está vazio.'
  if (file.size > MAX_FILE_BYTES) return 'O ficheiro excede o tamanho máximo de 20 MB.'
  return null
}

function refuseInvalid(file: File) {
  const problem = fileProblem(file)
  if (problem) throw new ApiError({ type: 'about:blank', title: 'Ficheiro inválido', status: 422, code: 'domain_rule_violation', detail: problem })
}

/**
 * Envia um ficheiro para o storage sem passar pela API, em duas chamadas:
 * 1. pede à API um link assinado (a API confere o formato e o tamanho e regista o ficheiro como pendente);
 * 2. envia o ficheiro diretamente para o storage com esse link (sempre privado).
 * Devolve o `id` a usar nas outras telas; a API confere o conteúdo quando o ficheiro é usado pela primeira vez.
 */
export async function uploadFile(file: File): Promise<{ id: string }> {
  refuseInvalid(file)
  const slot = await endpoints.fileUploadSlot({ fileName: file.name, contentType: contentTypeOf(file.name)!, sizeBytes: file.size })
  await uploadToStorage(slot.url, file, slot.headers)
  return { id: slot.fileId }
}

/** Guarda o ficheiro escolhido e devolve o id a enviar: no storage (API real) ou neste navegador (demonstração). */
export async function storeFile(file: File): Promise<string> {
  if (API_MODE === 'http') return (await uploadFile(file)).id
  refuseInvalid(file)
  return rememberUpload(file)
}
