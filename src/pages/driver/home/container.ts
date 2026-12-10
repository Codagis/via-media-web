import { useIndependent, useMonthly } from '@/components/driver/area'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CampaignInvite, FleetInvite } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { toast, useAction } from '@/shared/ui/feedback'
import { ApiError } from '@/shared/api/client'
import { errorMessage } from '@/shared/api/errors'
import { uploadIdFor } from '@/shared/lib/fileStore'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

export const TERMINAL = ['COMPLETED', 'RELEASED', 'NO_SHOW', 'REJECTED_DAMAGE']

/** Estado e ações de NextPaymentCard. */
export function useNextPaymentCard() {
  const { data = [] } = useQuery({ queryKey: qk.eligibility, queryFn: endpoints.payoutEligibility })
  const ready = data.find((e) => e.eligible)
  const next = data.filter((e) => !e.eligible && e.installment && e.nextAllowedAt).sort((a, b) => a.nextAllowedAt!.localeCompare(b.nextAllowedAt!))[0]
  const e = ready ?? next
  return { ready, e }
}

/** Estado e ações de InvitesPrompt. */
export function useInvitesPrompt() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['my-invites'], queryFn: endpoints.myInvites, refetchInterval: 30_000 })
  const items = [...(data?.fleet ?? []).map((i) => ({ type: 'fleet' as const, i })), ...(data?.campaigns ?? []).map((i) => ({ type: 'campaign' as const, i }))]
  const first = items[0]
  const seenKey = first ? `vm-invite-seen-${first.i.id}` : ''
  const [dismissed, setDismissed] = useState<string | null>(null)
  let seen: boolean
  try {
    seen = !!seenKey && sessionStorage.getItem(seenKey) === '1'
  } catch {
    seen = false
  }
  const answer = useAction(
    (v: { type: 'fleet' | 'campaign'; id: string; accept: boolean }): Promise<FleetInvite | CampaignInvite> =>
      v.type === 'fleet' ? endpoints.answerFleetInvite(v.id, v.accept) : endpoints.answerCampaignInvite(v.id, v.accept),
    {
      success: (r) =>
        'kind' in r
          ? r.status === 'ACCEPTED'
            ? r.kind === 'TRANSFER'
              ? `Já está na frota ${r.fleetName}`
              : `Passou a trabalhar também com ${r.fleetName}`
            : 'Convite recusado'
          : r.status === 'ACCEPTED'
            ? `Está em "${r.campaignTitle}" pela frota`
            : 'Convite recusado',
      onSuccess: (r) => {
        // Ao mudar de frota, tudo muda (carro, campanhas, repasses): recarrega os dados todos.
        if ('kind' in r && r.kind === 'TRANSFER' && r.status === 'ACCEPTED') void qc.resetQueries()
        else
          void Promise.all([
            qc.invalidateQueries({ queryKey: ['my-invites'] }),
            qc.invalidateQueries({ queryKey: qk.cvs }),
            qc.invalidateQueries({ queryKey: qk.campaigns }),
            qc.invalidateQueries({ queryKey: qk.myFleetRepasses }),
          ])
      },
    },
  )
  return { items, first, seenKey, dismissed, setDismissed, seen, answer }
}

/** Estado e ações de DriverHome. */
export function useDriverHome() {
  const { data: me } = useMe()
  const independent = useIndependent()
  const monthly = useMonthly()
  const vehicles = useQuery({ queryKey: qk.vehicles, queryFn: endpoints.vehicles })
  const cvs = useQuery({ queryKey: qk.cvs, queryFn: () => endpoints.campaignVehicles() })
  const tracking = useQuery({ queryKey: qk.tracking, queryFn: endpoints.tracking })
  const campaigns = useQuery({ queryKey: qk.campaigns, queryFn: endpoints.campaigns, enabled: independent })
  return { me, independent, monthly, vehicles, cvs, tracking, campaigns }
}

/** Estado e ações de FleetRepasseLine. */
export function useFleetRepasseLine({
  campaignId,
  fleetOrgId,
}: Pick<{ campaignId: string; fleetOrgId: string; fleetName: string }, 'campaignId' | 'fleetOrgId'>) {
  const { data } = useQuery({ queryKey: qk.myFleetRepasses, queryFn: endpoints.myFleetRepasses })
  const r = data?.find((x) => x.campaignId === campaignId && x.fleetOrgId === fleetOrgId)
  return { r }
}

/** O que o motorista independente já enviou em «Complete o seu registo» (a API ainda não diz o que falta). */
export type RegistrationStep = 'iban' | 'citizen' | 'vehicle'

const stepsKey = (userId: string) => `via-media.registo.${userId}`

function savedSteps(userId: string): RegistrationStep[] {
  try {
    return JSON.parse(localStorage.getItem(stepsKey(userId)) ?? '[]') as RegistrationStep[]
  } catch {
    return []
  }
}

/**
 * «Complete o seu registo» (T-00.03): depois de entrar, o motorista independente com a conta por validar envia o
 * comprovativo do IBAN, o Cartão de Cidadão e o certificado de matrícula do veículo do cadastro. Cada ficheiro sobe
 * para o storage no campo (uploadFile) e aqui só segue o `fileId`.
 */
export function useCompleteRegistration() {
  const qc = useQueryClient()
  const { data: me } = useMe()
  const show = !!me && me.roles.includes('INDEPENDENT_DRIVER') && me.approval === 'PENDING'
  const vehicles = useQuery({ queryKey: qk.vehicles, queryFn: endpoints.vehicles, enabled: show, retry: false })
  /** O veículo do cadastro, à espera do certificado. Sem a lista dos veículos na API, este passo não aparece. */
  const vehicle = vehicles.data?.find((v) => v.status === 'PENDING_DOCS') ?? null
  const [done, setDone] = useState<RegistrationStep[]>(() => (me ? savedSteps(me.id) : []))
  const [files, setFiles] = useState({ iban: '', citizenFront: '', citizenBack: '', vehicleFront: '', vehicleBack: '' })
  const [errors, setErrors] = useState<Partial<Record<RegistrationStep, string>>>({})
  const finish = (step: RegistrationStep) => {
    const next = [...new Set([...done, step])]
    setDone(next)
    setErrors(({ [step]: _, ...rest }) => rest)
    try {
      if (me) localStorage.setItem(stepsKey(me.id), JSON.stringify(next))
    } catch {
      /* sem armazenamento: o passo volta a aparecer na próxima visita */
    }
  }
  const fail = (step: RegistrationStep, e: unknown) => setErrors((x) => ({ ...x, [step]: errorMessage(e).detail }))
  const idOf = (name: string) => uploadIdFor(name)

  const sides = (front: string, back: string) => {
    const frontFileId = idOf(front)
    const backFileId = idOf(back)
    if (!frontFileId || !backFileId) throw new Error('Anexe a frente e o verso do documento.')
    return { frontFileId, backFileId }
  }
  const SENT: Record<RegistrationStep, string> = {
    iban: 'Comprovativo enviado: a Via Media valida o IBAN',
    citizen: 'Cartão de Cidadão enviado: a Via Media vai verificá-lo',
    vehicle: 'Certificado de matrícula enviado: a Via Media vai verificá-lo',
  }
  /** Envia um passo. Os erros ficam no próprio passo (sem aviso flutuante); o botão fica bloqueado enquanto corre. */
  const submit = useMutation({
    mutationFn: async (step: RegistrationStep) => {
      if (step === 'iban') {
        const id = idOf(files.iban)
        if (!id) throw new Error('Anexe o comprovativo bancário.')
        return void (await endpoints.sendIbanProof(id))
      }
      if (step === 'citizen') return void (await endpoints.submitDocument({ kind: 'CITIZEN_CARD', ...sides(files.citizenFront, files.citizenBack) }))
      await endpoints.submitDocument({ kind: 'VEHICLE_REGISTRATION', vehicleId: vehicle!.id, ...sides(files.vehicleFront, files.vehicleBack) })
      await qc.invalidateQueries({ queryKey: qk.vehicles })
    },
    onSuccess: (_, step) => {
      toast.success(SENT[step])
      finish(step)
    },
    onError: (e, step) => {
      // O IBAN já tem comprovativo (enviado noutro aparelho): o passo está feito.
      if (step === 'iban' && e instanceof ApiError && e.status === 409) return finish('iban')
      fail(step, e)
    },
  })
  const send = (step: RegistrationStep) => {
    if (!submit.isPending) submit.mutate(step)
  }
  const sending = submit.isPending ? submit.variables : null
  const steps: RegistrationStep[] = vehicle ? ['iban', 'citizen', 'vehicle'] : ['iban', 'citizen']
  const pending = steps.filter((s) => !done.includes(s))
  return { show: show && pending.length > 0, steps, done, files, setFiles, errors, send, sending, vehicle }
}
