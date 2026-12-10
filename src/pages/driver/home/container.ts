import { useIndependent, useMonthly } from '@/components/driver/area'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { AccountRequirement, AccountRequirementCode, CampaignInvite, FleetInvite } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { toast, useAction } from '@/shared/ui/feedback'
import { ApiError } from '@/shared/api/client'
import { errorMessage } from '@/shared/api/errors'
import { uploadIdFor } from '@/shared/lib/fileStore'
import { registrationSteps, requirementKey, showsRegistration } from '@/shared/lib/accountStatus'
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

type StepFiles = { front: string; back: string }

/**
 * «Complete o seu registo» (T-00.03, T-00.05): o motorista independente com a conta por validar envia o comprovativo do
 * IBAN, o Cartão de Cidadão e o certificado de matrícula de cada veículo. O que falta vem sempre da API
 * (`GET /me/account-status`), por isso um passo enviado noutro aparelho já não aparece e um envio recusado volta com o
 * motivo. Cada ficheiro sobe para o storage no campo (uploadFile) e aqui só segue o `fileId`.
 */
export function useCompleteRegistration() {
  const qc = useQueryClient()
  const { data: me } = useMe()
  const show = showsRegistration(me)
  const status = useQuery({ queryKey: qk.accountStatus, queryFn: endpoints.accountStatus, enabled: show })
  const steps = registrationSteps(status.data?.pending ?? [])
  const [files, setFiles] = useState<Record<string, StepFiles>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const filesOf = (r: AccountRequirement): StepFiles => files[requirementKey(r)] ?? { front: '', back: '' }
  const setStepFiles = (r: AccountRequirement, front: string, back = '') => setFiles((x) => ({ ...x, [requirementKey(r)]: { front, back } }))
  const clear = (key: string) => {
    setErrors(({ [key]: _, ...rest }) => rest)
    setFiles(({ [key]: _, ...rest }) => rest)
  }
  const refresh = () => qc.invalidateQueries({ queryKey: qk.accountStatus })

  const sides = (f: StepFiles) => {
    const frontFileId = uploadIdFor(f.front)
    const backFileId = uploadIdFor(f.back)
    if (!frontFileId || !backFileId) throw new Error('Anexe a frente e o verso do documento.')
    return { frontFileId, backFileId }
  }
  const SENT: Partial<Record<AccountRequirementCode, string>> = {
    IBAN_PROOF: 'Comprovativo enviado: a Via Media valida o IBAN',
    CITIZEN_CARD: 'Cartão de Cidadão enviado: a Via Media vai verificá-lo',
    VEHICLE_REGISTRATION: 'Certificado de matrícula enviado: a Via Media vai verificá-lo',
  }
  /** Envia um passo. Os erros ficam no próprio passo (sem aviso flutuante); o botão fica bloqueado enquanto corre. */
  const submit = useMutation({
    mutationFn: async (r: AccountRequirement) => {
      const f = filesOf(r)
      if (r.code === 'IBAN_PROOF') {
        const id = uploadIdFor(f.front)
        if (!id) throw new Error('Anexe o comprovativo bancário.')
        return void (await endpoints.sendIbanProof(id))
      }
      if (r.code === 'CITIZEN_CARD') return void (await endpoints.submitDocument({ kind: 'CITIZEN_CARD', ...sides(f) }))
      await endpoints.submitDocument({ kind: 'VEHICLE_REGISTRATION', vehicleId: r.vehicleId!, ...sides(f) })
    },
    onSuccess: async (_, r) => {
      toast.success(SENT[r.code]!)
      clear(requirementKey(r))
      // O item sai da lista do que falta.
      await refresh()
    },
    onError: (e, r) => {
      // O comprovativo já foi enviado (noutro aparelho): a lista do que falta está desatualizada.
      if (r.code === 'IBAN_PROOF' && e instanceof ApiError && e.status === 409) {
        clear(requirementKey(r))
        return void refresh()
      }
      setErrors((x) => ({ ...x, [requirementKey(r)]: errorMessage(e).detail }))
    },
  })
  const send = (r: AccountRequirement) => {
    if (!submit.isPending) submit.mutate(r)
  }
  const sending = submit.isPending && submit.variables ? requirementKey(submit.variables) : null
  return { show, status, approval: me?.approval, steps, filesOf, setStepFiles, errors, send, sending }
}
