import type { Campaign } from '@/shared/api/types'
import {
  applicationText,
  AUDIENCE,
  CATEGORY,
  DAMAGE_POLICY,
  date,
  hasExterior,
  money,
  monthlyAmount,
  paymentPlanText,
  VINYL_SIZE,
  zonesText,
} from '@/shared/lib/format'
import { Badge, Notice } from '@/shared/ui/kit'
import { Calendar, Euro, MapPin, ShieldAlert, Wrench } from 'lucide-react'

export function CampaignFacts({ c, compact, hideValue }: { c: Campaign; compact?: boolean; hideValue?: boolean }) {
  const rows: [string, React.ReactNode][] = [
    ['Empresa de publicidade', c.agencyName],
    ['Marca / anunciante', c.advertiserName],
    ['Período', `${date(c.startsOn)} → ${date(c.endsOn)}`],
    ['Veículos necessários', `${c.vehiclesRequired} (${c.vehiclesConfirmed} confirmados)`],
    ['Veículos por local', zonesText(c.zones)],
    ['Quem pode participar', AUDIENCE[c.audience ?? 'ALL'].label],
    ['Instalação', `${date(c.installation.date)} às ${c.installation.time} · ${c.installation.location}`],
    ['Remoção', c.removal ? `${date(c.removal.date)} às ${c.removal.time} · ${c.removal.location}` : 'Sem remoção agendada na plataforma'],
    ['Quem paga', c.paymentBy === 'AGENCY' ? `${c.agencyName} (empresa de publicidade)` : 'Via Media'],
    ['Aplicação', hasExterior(c.applicationTypes) ? `${applicationText(c)} · vinil ${VINYL_SIZE[c.vinylSize].toLowerCase()}` : applicationText(c)],
  ]
  if (!hideValue)
    rows.splice(2, 0, [
      'Valor a receber',
      <>
        <span className="font-semibold">{money(monthlyAmount(c))} + IVA por mês</span>{' '}
        <span className="text-[12px] text-muted">
          ({money(c.amountPerVehicle)} sem IVA no total da campanha · {paymentPlanText(c.paymentPlan).toLowerCase()})
        </span>
      </>,
    ])
  if (c.minDailyKm) rows.push(['Quilometragem mínima', `${c.minDailyKm} km/dia`])
  if (c.removal && c.removalByInstaller) rows.push(['Prazo de reclamação', c.claimDays ? `${c.claimDays} dias depois da remoção` : 'Sem prazo definido'])
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {c.categories.map((k) => (
          <Badge key={k} tone="blue">
            {CATEGORY[k].label}
          </Badge>
        ))}
      </div>
      <dl className={compact ? 'grid gap-2.5' : 'grid gap-x-6 gap-y-3 sm:grid-cols-2'}>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-[12px] font-semibold text-muted">{k}</dt>
            <dd className="text-sm text-navy">{v}</dd>
          </div>
        ))}
      </dl>
      <div>
        <p className="text-[12px] font-semibold text-muted">Condições específicas</p>
        <p className="mt-0.5 text-sm text-navy">{c.conditions}</p>
      </div>
      {c.removal && c.removalConditions && (
        <div>
          <p className="text-[12px] font-semibold text-muted">Condições da remoção</p>
          <p className="mt-0.5 text-sm text-navy">{c.removalConditions}</p>
        </div>
      )}
      {c.installRules.length > 0 && (
        <div>
          <p className="text-[12px] font-semibold text-muted">Regras para a instalação</p>
          <ul className="mt-0.5 list-disc pl-5 text-sm text-navy">
            {c.installRules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      <Notice tone="amber" icon={<ShieldAlert className="size-4" />} title="Regra de danos">
        {DAMAGE_POLICY[c.damagePolicy].rule}
      </Notice>
    </div>
  )
}

export function CampaignMiniFacts({ c, hideValue }: { c: Campaign; hideValue?: boolean }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
      {!hideValue && (
        <span className="inline-flex items-center gap-1">
          <Euro className="size-3.5" /> {money(monthlyAmount(c))} + IVA/mês
        </span>
      )}
      <span className="inline-flex items-center gap-1">
        <Calendar className="size-3.5" /> {date(c.startsOn)} → {date(c.endsOn)}
      </span>
      <span className="inline-flex items-center gap-1">
        <MapPin className="size-3.5" /> {c.targetZone}
      </span>
      <span className="inline-flex items-center gap-1">
        <Wrench className="size-3.5" /> instalação {date(c.installation.date)}
      </span>
    </div>
  )
}
