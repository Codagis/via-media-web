import { useIndependent, useMonthly } from '@/components/driver/area'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CampaignInvite, FleetInvite } from '@/shared/api/types'
import { useMe } from '@/shared/auth/session'
import { useAction } from '@/shared/ui/feedback'
import { useQuery, useQueryClient } from '@tanstack/react-query'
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
