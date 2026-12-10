/**
 * Na demonstração não há servidor de ficheiros: o que a pessoa anexa fica no próprio navegador (IndexedDB), que é
 * partilhado pelos separadores. Assim, quem confere um recibo vê o ficheiro que foi mesmo carregado, noutro
 * perfil ou noutro separador. Na API real, o ficheiro vai para o storage por URL pré-assinada (`uploadFile`) e aqui
 * fica só o id que a API lhe deu.
 */
const DB_NAME = 'vm-files'
const STORE = 'files'

let opening: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return opening
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export interface StoredFile {
  name: string
  type: string
  blob: Blob
}

/** O último ficheiro escolhido com cada nome, neste separador: o pedido que o envia leva o id dele. */
const recent = new Map<string, string>()

/** Guarda o ficheiro escolhido num campo de anexo. Devolve o id com que fica guardado. */
export function rememberUpload(file: File): string {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  recent.set(file.name, id)
  void run('readwrite', (s) => s.put({ name: file.name, type: file.type, blob: file } satisfies StoredFile, id)).catch(() => recent.delete(file.name))
  return id
}

/** API real: o id que a API deu ao ficheiro enviado com este nome (o envio é feito por `uploadFile`). */
export function rememberUploadedFile(name: string, fileId: string) {
  recent.set(name, fileId)
}

/** O id do ficheiro que acabou de ser anexado com este nome (ou nada, se não foi anexado neste separador). */
export const uploadIdFor = (name: string | null | undefined) => (name ? (recent.get(name) ?? null) : null)

/** O nome com que o ficheiro foi anexado neste separador (o contrário de `uploadIdFor`). */
export const uploadNameFor = (id: string) => [...recent].find(([, v]) => v === id)?.[0] ?? null

export async function getStoredFile(id: string): Promise<StoredFile | null> {
  try {
    return ((await run('readonly', (s) => s.get(id))) as StoredFile | undefined) ?? null
  } catch {
    return null
  }
}
