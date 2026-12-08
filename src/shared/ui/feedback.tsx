import { useState } from 'react'
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { create } from 'zustand'
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react'
import { errorMessage } from '@/shared/api/errors'
import type { Photo } from '@/shared/api/types'
import { ANGLE_LABEL } from '@/shared/native/proof'
import { dateTime } from '@/shared/lib/format'
import { Button, cn, Modal } from './kit'

type ToastTone = 'success' | 'error' | 'info'
interface Toast {
  id: number
  tone: ToastTone
  title: string
  body?: string
}

const useToasts = create<{ items: Toast[]; push: (t: Omit<Toast, 'id'>) => void; drop: (id: number) => void }>((set) => ({
  items: [],
  push: (t) => {
    const id = Date.now() + Math.random()
    set((s) => ({ items: [...s.items.slice(-3), { ...t, id }] }))
    setTimeout(() => set((s) => ({ items: s.items.filter((x) => x.id !== id) })), t.tone === 'error' ? 7000 : 4500)
  },
  drop: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
}))

export const toast = {
  success: (title: string, body?: string) => useToasts.getState().push({ tone: 'success', title, body }),
  error: (title: string, body?: string) => useToasts.getState().push({ tone: 'error', title, body }),
  info: (title: string, body?: string) => useToasts.getState().push({ tone: 'info', title, body }),
  /** Mostra um erro da API com o título e o texto em português do mapa de códigos (shared/api/errors). */
  fromError: (e: unknown) => {
    const { title, detail } = errorMessage(e)
    useToasts.getState().push({ tone: 'error', title, body: detail })
  },
}

interface ConfirmRequest {
  title: string
  body?: string
  /** Texto do botão que confirma (ex.: "Bloquear"). */
  confirmLabel?: string
  /** Ações que não se desfazem (bloquear, apagar, cancelar) ficam a vermelho. */
  danger?: boolean
}

const useConfirmStore = create<{
  open: (ConfirmRequest & { resolve: (ok: boolean) => void }) | null
  set: (o: ConfirmRequest & { resolve: (ok: boolean) => void }) => void
  close: (ok: boolean) => void
}>((set, get) => ({
  open: null,
  set: (o) => {
    get().open?.resolve(false)
    set({ open: o })
  },
  close: (ok) => {
    get().open?.resolve(ok)
    set({ open: null })
  },
}))

/**
 * Pede confirmação antes de uma ação, numa janela da Via Media (em vez do confirm() do browser).
 * Ex.: `if (await confirmAction({ title: 'Bloquear o acesso?', danger: true })) block.mutate()`.
 */
export const confirmAction = (request: ConfirmRequest) => new Promise<boolean>((resolve) => useConfirmStore.getState().set({ ...request, resolve }))

/** A janela de confirmação: montada uma vez na raiz, ao lado do Toaster. */
export function ConfirmHost() {
  const { open, close } = useConfirmStore()
  return (
    <Modal
      open={!!open}
      onClose={() => close(false)}
      title={open?.title ?? ''}
      footer={
        <>
          <Button variant="secondary" onClick={() => close(false)}>
            Voltar
          </Button>
          <Button variant={open?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
            {open?.confirmLabel ?? 'Confirmar'}
          </Button>
        </>
      }
    >
      {open?.body && <p className="text-sm text-graphite">{open.body}</p>}
    </Modal>
  )
}

export function Toaster() {
  const { items, drop } = useToasts()
  return (
    <div className="pointer-events-none fixed top-4 right-4 left-4 z-[60] flex flex-col items-end gap-2 sm:left-auto" aria-live="polite">
      {items.map((t) => (
        <div
          key={t.id}
          className={cn(
            'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-white px-4 py-3 shadow-lg',
            t.tone === 'error' ? 'border-bad/25' : t.tone === 'success' ? 'border-ok/25' : 'border-electric/25',
          )}
        >
          {t.tone === 'success' ? (
            <CircleCheck className="mt-0.5 size-5 text-ok" />
          ) : t.tone === 'error' ? (
            <CircleAlert className="mt-0.5 size-5 text-bad" />
          ) : (
            <Info className="mt-0.5 size-5 text-electric" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-navy">{t.title}</p>
            {t.body && <p className="mt-0.5 text-[13px] text-muted">{t.body}</p>}
          </div>
          <button onClick={() => drop(t.id)} className="text-muted hover:text-navy" aria-label="Fechar">
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  )
}

/** useMutation com o padrão da app: toast de sucesso/erro e invalidação das listas afetadas. */
export function useAction<TVars, TResult>(
  fn: (v: TVars) => Promise<TResult>,
  opts: { success?: string | ((r: TResult) => string); invalidate?: QueryKey[]; onSuccess?: (r: TResult, v: TVars) => void } = {},
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r, v) => {
      await Promise.all((opts.invalidate ?? []).map((key) => qc.invalidateQueries({ queryKey: key })))
      qc.invalidateQueries({ queryKey: ['notifications'] })
      if (opts.success) toast.success(typeof opts.success === 'function' ? opts.success(r) : opts.success)
      opts.onSuccess?.(r, v)
    },
    onError: (e) => toast.fromError(e),
  })
}

export function PhotoGrid({ photos, columns = 4, showMeta = true }: { photos: Photo[]; columns?: 2 | 3 | 4; showMeta?: boolean }) {
  const [open, setOpen] = useState<Photo | null>(null)
  if (!photos.length) return <p className="text-[13px] text-muted">Sem fotografias.</p>
  return (
    <>
      <div
        className={cn(
          'grid gap-2',
          columns === 2 && 'grid-cols-2',
          columns === 3 && 'grid-cols-2 sm:grid-cols-3',
          columns === 4 && 'grid-cols-2 sm:grid-cols-4',
        )}
      >
        {photos.map((p) => (
          <button key={p.id} onClick={() => setOpen(p)} className="group relative overflow-hidden rounded-lg border border-line bg-surface text-left">
            <img src={p.url} alt={ANGLE_LABEL[p.angle]} className="aspect-[4/3] w-full object-cover transition-transform group-hover:scale-[1.02]" />
            <span className="absolute bottom-1 left-1 rounded bg-navy/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">{ANGLE_LABEL[p.angle]}</span>
            {p.flagged && (
              <span className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-warn text-white" title={p.flagReasons.join('; ')}>
                <TriangleAlert className="size-3" />
              </span>
            )}
          </button>
        ))}
      </div>
      <Modal
        open={!!open}
        onClose={() => setOpen(null)}
        title={open ? ANGLE_LABEL[open.angle] : ''}
        subtitle={open && showMeta ? `Capturada ${dateTime(open.capturedAt)} · recebida ${dateTime(open.receivedAt)}` : undefined}
        wide
      >
        {open && (
          <div className="space-y-3">
            <img src={open.url} alt="" className="w-full rounded-lg border border-line" />
            {showMeta && (
              <div className="grid gap-1 text-[12px] text-muted">
                <span>
                  SHA-256: <code className="break-all text-graphite">{open.sha256}</code>
                </span>
                {open.gps && (
                  <span>
                    GPS: {open.gps.lat.toFixed(5)}, {open.gps.lng.toFixed(5)} (±{Math.round(open.gps.accuracy)} m)
                  </span>
                )}
                <span>Por: {open.takenBy}</span>
                {open.flagged && <span className="font-semibold text-warn">Para revisão: {open.flagReasons.join('; ')}</span>}
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  )
}
