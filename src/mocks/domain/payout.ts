import type { Campaign, CampaignVehicle, Organization, PayoutEligibility, PayoutLine, PayoutRequest } from '@/shared/api/types'
import { VAT_RATE } from '@/shared/lib/fields'
import { campaignMonths } from './pricing'

const DAY = 86_400_000

const isoDate = (t: number) => new Date(t).toISOString().slice(0, 10)
const round2 = (n: number) => Math.round(n * 100) / 100

const PAYABLE_STATUSES = ['INSTALLED', 'ACTIVE', 'REMOVED', 'COMPLETED', 'INCIDENT'] as const

/** As frotas faturam sempre com IVA; o independente só se não estiver isento. */
export const chargesVat = (org: Pick<Organization, 'type' | 'vatRegime'>) => org.type === 'FLEET' || org.vatRegime !== 'EXEMPT'
export const vatOf = (net: number, org: Pick<Organization, 'type' | 'vatRegime'>) => (chargesVat(org) ? round2(net * VAT_RATE) : 0)

/** Dia `day` do mês `offset` meses depois de `iso`, sem passar do último dia desse mês. */
function monthDay(iso: string, offset: number, day: number) {
  const d = new Date(`${iso}T00:00:00Z`)
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth() + offset
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return isoDate(Date.UTC(y, m, Math.min(day, last)))
}

/** Datas a partir das quais se carrega cada fatura-recibo: uma, no pagamento único, ou uma por mês da campanha. */
export function installmentDates(c: Pick<Campaign, 'paymentPlan' | 'startsOn' | 'endsOn'>): string[] {
  const plan = c.paymentPlan
  if (plan.kind === 'SINGLE') return [plan.date]
  return Array.from({ length: campaignMonths(c.startsOn, c.endsOn) }, (_, i) => monthDay(c.startsOn, i + 1, plan.day))
}

/** O período que cada prestação paga: o mês correspondente, ou a campanha inteira no pagamento único. */
export function installmentPeriod(c: Pick<Campaign, 'paymentPlan' | 'startsOn' | 'endsOn'>, installment: number) {
  if (c.paymentPlan.kind === 'SINGLE') return { periodFrom: c.startsOn, periodTo: c.endsOn }
  const start = new Date(`${c.startsOn}T00:00:00Z`)
  const from = isoDate(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + installment - 1, start.getUTCDate()))
  const next = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + installment, start.getUTCDate())
  const to = isoDate(Math.min(next - DAY, Date.parse(c.endsOn)))
  return { periodFrom: from, periodTo: to }
}

/** Valor de cada prestação por carro, sem IVA. */
export const installmentAmount = (c: Pick<Campaign, 'paymentPlan' | 'monthlyAmount' | 'amountPerVehicle'>) =>
  c.paymentPlan.kind === 'SINGLE' ? c.amountPerVehicle : c.monthlyAmount

/**
 * Regras do pedido de pagamento: campanha a decorrer, carro instalado, IBAN validado e a data da prestação
 * já chegou. A frota recebe num único pagamento o valor de todos os carros; o independente, o do próprio carro.
 */
export function payoutEligibility(args: {
  org: Organization
  campaign: Campaign
  campaignVehicles: CampaignVehicle[]
  previous: PayoutRequest[]
  now: string
}): PayoutEligibility {
  const { org, campaign, now } = args
  const reasons: string[] = []
  const today = isoDate(Date.parse(now))
  const mine = args.campaignVehicles.filter(
    (cv) => cv.campaignId === campaign.id && cv.orgId === org.id && (PAYABLE_STATUSES as readonly string[]).includes(cv.status),
  )
  const taken = new Set(
    args.previous.filter((p) => p.campaignId === campaign.id && p.beneficiaryOrgId === org.id && p.status !== 'REJECTED').map((p) => p.installment),
  )
  const dates = installmentDates(campaign)
  const next = dates.findIndex((_, i) => !taken.has(i + 1))

  if (org.type !== 'FLEET' && org.type !== 'INDEPENDENT') reasons.push('Só frotas e motoristas independentes pedem pagamento.')
  if (!mine.length) reasons.push('Nenhum veículo instalado nesta campanha.')
  if (!['ACTIVE', 'REMOVING', 'COMPLETED'].includes(campaign.status)) reasons.push('A campanha ainda não está ativa.')
  if (!org.iban) reasons.push('Falta o IBAN validado pela administração.')
  if (next < 0) reasons.push('Todas as prestações desta campanha já foram pedidas.')
  else if (dates[next] > today) reasons.push('A data desta prestação ainda não chegou.')

  const perVehicle = installmentAmount(campaign)
  const lines: PayoutLine[] = mine.map((cv) => ({ campaignVehicleId: cv.id, plate: cv.plate, driverName: cv.driverName, amount: perVehicle }))
  const estimatedAmount = round2(lines.reduce((s, l) => s + l.amount, 0))

  return {
    campaignId: campaign.id,
    campaignTitle: campaign.title,
    payerName: campaign.paymentBy === 'AGENCY' ? campaign.agencyName : 'Via Media, Lda.',
    eligible: reasons.length === 0 && estimatedAmount > 0,
    reasons,
    nextAllowedAt: next < 0 ? null : dates[next],
    installment: next < 0 ? null : next + 1,
    installments: dates.length,
    estimatedAmount,
    vatAmount: vatOf(estimatedAmount, org),
    lines,
  }
}

/** Um pagamento é disponibilizado em até 5 dias úteis depois de a fatura-recibo ser aceite. */
export function addBusinessDays(iso: string, days: number) {
  let t = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)
  let left = days
  while (left > 0) {
    t += DAY
    const wd = new Date(t).getUTCDay()
    if (wd !== 0 && wd !== 6) left--
  }
  return isoDate(t)
}
