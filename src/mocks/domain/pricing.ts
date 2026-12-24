import type { Category, PricingQuote, PricingQuoteInput, PricingRules } from '@/shared/api/types'

export const DEFAULT_PRICING_RULES: PricingRules = {
  basePerMonth: { STANDARD: 110, PREMIUM: 150, GREEN: 135, PLUS: 160 },
  cityFactor: { Lisboa: 1.15, Porto: 1.1, Setúbal: 1.0, Braga: 0.95, Faro: 1.05, Coimbra: 0.95, Aveiro: 0.95, Leiria: 0.9 },
  // Cada local soma ao fator: portas dianteiras e traseiras juntas dão 1, como antes.
  applicationFactor: {
    FRONT_DOORS: 0.5,
    REAR_DOORS: 0.5,
    FRONT_FENDERS: 0.3,
    ROOF: 0.6,
    WINDSHIELD: 0.3,
    REAR_WINDOW: 0.4,
    INTERIOR: 0.5,
    FULL_WRAP: 2.1,
  },
  sizeFactor: { SMALL: 0.85, MEDIUM: 1, LARGE: 1.25 },
  durationDiscount: [
    { minMonths: 3, pct: 5 },
    { minMonths: 6, pct: 10 },
  ],
  platformFeePct: 22,
}

const DAY = 86_400_000

export function campaignDays(startsOn: string, endsOn: string): number {
  return Math.max(1, Math.round((Date.parse(endsOn) - Date.parse(startsOn)) / DAY) + 1)
}

/** Meses da campanha para pagamento: cada mês é uma prestação no plano mensal. */
export const campaignMonths = (startsOn: string, endsOn: string) => Math.max(1, Math.round(campaignDays(startsOn, endsOn) / 30))

const round5 = (n: number) => Math.round(n / 5) * 5
const round2 = (n: number) => Math.round(n * 100) / 100

/** O preço do plano por carro e por mês vem da conta, não do pedido: dá a gestão da Via Media. */
type QuoteInput = PricingQuoteInput & { planFeePerVehicle?: number }

/**
 * PricingEngine: valor por veículo a partir de categoria, cidade, duração, tipo de aplicação e tamanho.
 * Com várias categorias o valor da campanha é o da categoria mais cara (o contrato tem um único amount_per_vehicle).
 */
export function quote(input: QuoteInput, rules: PricingRules = DEFAULT_PRICING_RULES): PricingQuote {
  const days = campaignDays(input.startsOn, input.endsOn)
  const months = campaignMonths(input.startsOn, input.endsOn)
  const cityFactor = input.districts.length ? Math.max(...input.districts.map((d) => rules.cityFactor[d] ?? 1)) : 1
  const discount = rules.durationDiscount.filter((d) => months >= d.minMonths).reduce((max, d) => Math.max(max, d.pct), 0)
  const types = input.applicationTypes.length ? input.applicationTypes : (['FRONT_DOORS'] as const)
  const appFactor = round2(types.reduce((s, t) => s + (rules.applicationFactor[t] ?? DEFAULT_PRICING_RULES.applicationFactor[t] ?? 0), 0))
  const sizeFactor = rules.sizeFactor[input.vinylSize]
  const categories: Category[] = input.categories.length ? input.categories : ['STANDARD']

  const breakdown = categories.map((category) => ({
    category,
    perVehicle: round5(
      (rules.basePerMonth[category] ?? DEFAULT_PRICING_RULES.basePerMonth[category]) * cityFactor * appFactor * sizeFactor * months * (1 - discount / 100),
    ),
  }))
  const suggested = Math.max(...breakdown.map((b) => b.perVehicle))
  const suggestedMonthly = round5(suggested / months)
  // A empresa de publicidade indica o valor por mês; o cálculo fica como sugestão.
  const monthlyAmount = input.monthlyAmount && input.monthlyAmount > 0 ? round2(input.monthlyAmount) : suggestedMonthly
  const amountPerVehicle = round2(monthlyAmount * months)
  const participantsTotal = round2(amountPerVehicle * input.vehiclesRequired)
  // A gestão da Via Media é o plano: preço por carro e por mês. Sem plano, fica a percentagem antiga.
  const platformFee =
    input.planFeePerVehicle != null
      ? round2(input.planFeePerVehicle * input.vehiclesRequired * months)
      : round2(participantsTotal * (rules.platformFeePct / 100))

  return {
    suggestedMonthly,
    monthlyAmount,
    amountPerVehicle,
    months,
    breakdown,
    factors: [
      { label: 'Duração', value: `${days} dias (${months.toLocaleString('pt-PT')} ${months === 1 ? 'mês' : 'meses'})` },
      { label: 'Fator cidade', value: `×${cityFactor.toFixed(2)}` },
      { label: types.length > 1 ? `Locais da aplicação (${types.length})` : 'Local da aplicação', value: `×${appFactor.toFixed(2)}` },
      { label: 'Tamanho do vinil', value: `×${sizeFactor.toFixed(2)}` },
      { label: 'Desconto de duração', value: discount ? `−${discount}%` : '—' },
    ],
    participantsTotal,
    platformFee,
    agencyTotal: round2(participantsTotal + platformFee),
  }
}
