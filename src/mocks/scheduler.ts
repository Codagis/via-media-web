import type { Campaign } from '@/shared/api/types'
import { audienceAllows, CONFIRM_RULE, DAMAGE_POLICY, date } from '@/shared/lib/format'
import { audit, emit, getDb, newId, notify, notifyCampaignOwners, nowMs, platformUsers, usersOfOrg, type CvRow } from './db'
import { agencyPlan, planChargesFor } from './domain/plans'
import { MUNICIPALITY_CENTERS } from './domain/geo'
import { installmentDates } from './domain/payout'
import { vehicleIneligibility } from './domain/reservation'

const HOUR = 3_600_000

// Gatilhos de outros módulos (por exemplo, a passagem a independente no fim da campanha), sem dependências circulares.
const jobs: (() => void)[] = []
export function registerJob(job: () => void) {
  jobs.push(job)
}
const DAY = 24 * HOUR
const iso = (t: number) => new Date(t).toISOString()
const slotTime = (cv: CvRow) => Date.parse(`${cv.slot.date}T${cv.slot.time || '09:00'}:00.000Z`)

function setStatus(cv: CvRow, to: CvRow['status'], at: number) {
  const before = cv.status
  cv.status = to
  cv.statusChangedAt = iso(at)
  audit('scheduler', 'campaign_vehicle.transition', `campaign_vehicle/${cv.id}`, { status: before }, { status: to }, iso(at))
}

/** Quem confirma a participação: o gestor da frota ou o independente; o motorista de frota não decide. */
function confirmers(cv: CvRow): string[] {
  return usersOfOrg(cv.orgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER'])
}

function driverAndManagers(cv: CvRow): string[] {
  return [...(cv.driverId ? [cv.driverId] : []), ...usersOfOrg(cv.orgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER'])]
}

/** Vaga aberta: a campanha volta à lista de quem tem carros elegíveis, e essas contas são avisadas. */
function announceOpenSlot(campaign: Campaign, releasedOrgId: string, at: number) {
  const d = getDb()
  const candidates = d.orgs
    .filter((o) => (o.type === 'FLEET' || o.type === 'INDEPENDENT') && o.id !== releasedOrgId && o.approval === 'APPROVED' && audienceAllows(campaign, o.type))
    .filter((o) => d.vehicles.some((v) => v.ownerOrgId === o.id && !vehicleIneligibility(v, campaign, d.campaigns, d.cvs)))
  for (const o of candidates)
    notify(
      usersOfOrg(o.id, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER']),
      'Vaga aberta numa campanha',
      `${campaign.advertiserName} — ${campaign.title}: abriu uma vaga. Aceite e indique a matrícula para a reservar.`,
      o.type === 'FLEET' ? `/fleet/campaigns/${campaign.id}` : `/driver/campaigns/${campaign.id}`,
      iso(at),
    )
}

/** A vaga reabre sozinha: enquanto a campanha não estiver completa, aparece na lista dos participantes. */
export function releaseSlot(cv: CvRow, at: number, reason: string) {
  const d = getDb()
  const campaign = d.campaigns.find((c) => c.id === cv.campaignId)!
  setStatus(cv, 'RELEASED', at)
  campaign.vehiclesConfirmed = Math.max(0, campaign.vehiclesConfirmed - 1)
  if (campaign.status === 'FILLED') campaign.status = 'OPEN'
  // Depois de as inscrições fecharem (24 h antes), a vaga já não volta à lista: a campanha segue com os carros que tem.
  const reopens = ['OPEN', 'FILLED', 'INSTALLING'].includes(campaign.status) && !campaign.enrollmentClosed
  emit(campaign.id, 'VehicleSlotReleased', `${cv.plate}: ${reason}.${reopens ? ' A vaga voltou a ficar aberta aos participantes.' : ''}`, iso(at))
  if (reopens) announceOpenSlot(campaign, cv.orgId, at)
}

export function reputation(orgId: string, delta: number, reason: string, at: number) {
  const d = getDb()
  d.reputation.push({ id: crypto.randomUUID(), orgId, at: iso(at), delta, reason })
  const o = d.orgs.find((x) => x.id === orgId)
  if (o && o.reputation !== null) o.reputation = Math.max(0, Math.min(100, o.reputation + delta))
}

/** Pontos de GPS simulados para veículos em campanha ativa (agregados diários, como o job horário). */
function simulateTracking(cv: CvRow, until: number) {
  const start = cv.trackedUntil ? Date.parse(cv.trackedUntil) + DAY : Date.parse(cv.installedAt ?? cv.slot.date)
  const lastDay = Math.floor(until / DAY) * DAY - DAY
  for (let t = Math.floor(start / DAY) * DAY; t <= lastDay; t += DAY) {
    const key = iso(t).slice(0, 10)
    if (cv.dailyKm[key]) continue
    const seed = (t / DAY + cv.plate.charCodeAt(0)) % 97
    const km = Math.round((70 + ((seed * 37) % 110)) * 10) / 10
    cv.dailyKm[key] = km
    const cities = MUNICIPALITY_CENTERS.filter((m) => m.district === 'Lisboa' || m.district === 'Setúbal')
    const a = cities[seed % cities.length].city
    const b = cities[(seed * 7) % cities.length].city
    cv.cityKm[a] = Math.round(((cv.cityKm[a] ?? 0) + km * 0.6) * 10) / 10
    cv.cityKm[b] = Math.round(((cv.cityKm[b] ?? 0) + km * 0.4) * 10) / 10
    cv.trackedUntil = key
  }
  const home = MUNICIPALITY_CENTERS[(cv.plate.charCodeAt(1) + Math.floor(until / HOUR)) % 7]
  cv.lastPos = {
    lat: home.lat + Math.sin(until / HOUR + cv.plate.length) * 0.02,
    lng: home.lng + Math.cos(until / HOUR + cv.plate.charCodeAt(3)) * 0.02,
    at: iso(until - 60_000 * 5),
  }
}

const AWAITING_INSTALLER: CvRow['status'][] = ['RESERVED', 'AWAITING_CONFIRMATION', 'CONFIRMED', 'FINAL_CONFIRMED']

/** A campanha só inicia quando o instalador deu baixa em todos os veículos: instalou, recusou por dano ou não compareceu. */
export function startCampaignIfReady(c: Campaign, now = nowMs()) {
  if (c.status !== 'INSTALLING') return
  const mine = getDb().cvs.filter((cv) => cv.campaignId === c.id)
  const installed = mine.filter((cv) => cv.status === 'INSTALLED')
  if (!installed.length || mine.some((cv) => AWAITING_INSTALLER.includes(cv.status))) return
  c.status = 'ACTIVE'
  c.startedAt = iso(now)
  for (const cv of installed) setStatus(cv, 'ACTIVE', now)
  emit(c.id, 'CampaignStarted', `Campanha iniciada com ${installed.length} veículos`, iso(now))
  // O plano cobra-se a partir de agora: por carro ativo, nas datas em que se pagam os participantes.
  const d = getDb()
  const charges = planChargesFor(c, installed.length, agencyPlan(d, c.agencyOrgId), newId)
  ;(d.planCharges ??= []).push(...charges)
  if (charges.length)
    notify(
      usersOfOrg(c.agencyOrgId, ['AGENCY_ADMIN']),
      'Cobrança do plano',
      `${c.title}: ${installed.length} carros × ${charges[0].pricePerVehicle.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} € por mês. Primeira cobrança a ${date(charges[0].dueOn)}.`,
      '/agency/plan',
      iso(now),
    )
  notifyCampaignOwners(
    c,
    'Campanha iniciada',
    `${c.advertiserName} — ${c.title} iniciou com ${installed.length} veículos. Aviso enviado também por e-mail.`,
    '',
    iso(now),
  )
  audit('scheduler', 'campaign.transition', `campaign/${c.id}`, { status: 'INSTALLING' }, { status: 'ACTIVE' })
}

/**
 * Gatilhos persistidos (Quartz/ShedLock na API real): confirmação 72 h antes, liberação 48 h antes, inscrições
 * fechadas e lembrete 24 h antes,
 * início/fim da campanha, prazo de reclamação, avisos de pagamento e atualização da lista de veículos.
 * Corre antes de cada pedido ao backend simulado.
 */
export function runScheduler() {
  const d = getDb()
  const now = nowMs()

  for (const cv of d.cvs) {
    const slot = slotTime(cv)
    const campaign = d.campaigns.find((c) => c.id === cv.campaignId)!
    const { askHours, releaseHours, closeHours } = CONFIRM_RULE
    // Carro de frota: é o gestor que o envia para a campanha, e ao enviá-lo já o confirma. Não há confirmação de 72 h.
    // O mesmo quando o plano da empresa de publicidade não tem as funções de no-show.
    if (
      (cv.status === 'RESERVED' || cv.status === 'AWAITING_CONFIRMATION') &&
      (d.orgs.find((o) => o.id === cv.orgId)?.type === 'FLEET' || campaign.noShowChecks === false)
    ) {
      setStatus(cv, 'CONFIRMED', now)
      if (d.orgs.find((o) => o.id === cv.orgId)?.type === 'FLEET') cv.byFleet = true
      cv.t48 = { sentAt: null, answeredAt: iso(now), answer: 'ACCEPTED' }
    }
    // O estado guarda-se em `t48` por compatibilidade: é a confirmação pedida 72 h antes.
    if (cv.status === 'RESERVED' && now >= slot - askHours * HOUR) {
      setStatus(cv, 'AWAITING_CONFIRMATION', Math.max(slot - askHours * HOUR, Date.parse(cv.statusChangedAt)))
      cv.t48 = { sentAt: iso(now), answeredAt: null, answer: null }
      notify(
        confirmers(cv),
        'Confirme a sua participação (72h)',
        `${campaign.advertiserName} — ${campaign.title}: instalação a ${cv.slot.date} às ${cv.slot.time}. Lembrete: ${DAMAGE_POLICY[campaign.damagePolicy].rule}`,
        null,
        iso(now),
      )
    }
    // Sem resposta até 48 h antes: a vaga é liberada sozinha e volta à lista dos participantes.
    if (cv.status === 'AWAITING_CONFIRMATION' && now >= slot - releaseHours * HOUR) {
      cv.t48 = { ...cv.t48, answer: 'NO_RESPONSE' }
      releaseSlot(cv, slot - releaseHours * HOUR, 'sem resposta à confirmação de 72h')
      notify(driverAndManagers(cv), 'Vaga liberada', `${cv.plate} saiu de "${campaign.title}" por falta de resposta à confirmação.`, null, iso(now))
    }
    // 24 h antes é só um lembrete do local, da data e da hora: não conta como confirmação nem como desistência.
    if (cv.status === 'CONFIRMED' && now >= slot - closeHours * HOUR && !cv.t24.sentAt) {
      cv.t24 = { sentAt: iso(now), answeredAt: null, answer: null }
      setStatus(cv, 'FINAL_CONFIRMED', now)
      notify(
        driverAndManagers(cv),
        'Lembrete da instalação',
        `${cv.plate}: instalação a ${date(cv.slot.date)} às ${cv.slot.time} em ${cv.slot.location}.`,
        null,
        iso(now),
      )
    }
  }

  for (const c of d.campaigns) {
    const mine = d.cvs.filter((cv) => cv.campaignId === c.id)
    const installAt = Date.parse(`${c.installation.date}T00:00:00.000Z`)
    // 24 h antes da instalação as inscrições fecham: a campanha segue com os carros que tiver.
    const firstSlot = Date.parse(`${c.installation.date}T${c.installation.time || '09:00'}:00.000Z`)
    if ((c.status === 'OPEN' || c.status === 'FILLED') && !c.enrollmentClosed && now >= firstSlot - CONFIRM_RULE.closeHours * HOUR) {
      c.enrollmentClosed = true
      const short = c.vehiclesRequired - c.vehiclesConfirmed
      emit(
        c.id,
        'EnrollmentClosed',
        `Inscrições fechadas: a campanha segue com ${c.vehiclesConfirmed}/${c.vehiclesRequired} veículos`,
        iso(firstSlot - CONFIRM_RULE.closeHours * HOUR),
      )
      if (short > 0)
        notifyCampaignOwners(
          c,
          'Inscrições fechadas',
          `${c.advertiserName} — ${c.title}: as inscrições fecharam 24 h antes da instalação com ${c.vehiclesConfirmed} de ${c.vehiclesRequired} veículos.`,
          '',
          iso(now),
        )
    }
    if ((c.status === 'OPEN' || c.status === 'FILLED') && now >= installAt) {
      c.status = 'INSTALLING'
      emit(c.id, 'InstallationStarted', 'Período de instalação iniciado', iso(installAt))
    }
    startCampaignIfReady(c, now)
    if (c.status === 'ACTIVE') {
      for (const cv of mine) if (cv.status === 'INSTALLED' && now >= Date.parse(c.startsOn)) setStatus(cv, 'ACTIVE', now)
      for (const cv of mine) if (cv.status === 'ACTIVE') simulateTracking(cv, Math.min(now, Date.parse(c.endsOn) + DAY))
      if (now >= Date.parse(c.endsOn) + DAY) {
        c.status = 'REMOVING'
        const removal = c.removal ? `Remoção a ${c.removal.date} às ${c.removal.time} em ${c.removal.location}.` : ''
        emit(c.id, 'CampaignEnded', c.removalByInstaller ? 'Campanha terminada; remoção agendada' : 'Campanha terminada', iso(now))
        notifyCampaignOwners(c, 'Campanha terminada', `${c.advertiserName} — ${c.title} terminou. ${removal}`.trim(), '', iso(now))
        for (const cv of mine.filter((x) => x.status === 'ACTIVE')) {
          if (c.removalByInstaller) {
            notify(driverAndManagers(cv), 'Remoção do vinil', `${cv.plate}: ${removal}`, null, iso(now))
            continue
          }
          // Remoção fora da plataforma: não há fotos nem prazo de reclamação a gerir, o veículo conclui já.
          setStatus(cv, 'COMPLETED', now)
          reputation(cv.orgId, 1, `Campanha concluída: ${c.title}`, now)
          notify(
            driverAndManagers(cv),
            'Pagamento final disponível',
            `${cv.plate}: "${c.title}" terminou. ${removal ? removal + ' ' : ''}Pode pedir o pagamento final.`,
            null,
            iso(now),
          )
        }
      }
    }
    if (c.status === 'REMOVING') {
      for (const cv of mine)
        // Sem prazo de reclamação nos padrões da empresa, conclui logo depois da remoção.
        if (cv.status === 'REMOVED' && (!cv.claimDeadline || now >= Date.parse(cv.claimDeadline))) {
          setStatus(cv, 'COMPLETED', cv.claimDeadline ? Date.parse(cv.claimDeadline) : now)
          reputation(cv.orgId, 1, `Campanha concluída: ${c.title}`, now)
          notify(
            driverAndManagers(cv),
            'Pagamento final disponível',
            `${cv.plate}: prazo de reclamação fechado em "${c.title}". Pode pedir o pagamento final.`,
            null,
            iso(now),
          )
        }
      const open = mine.filter((cv) => ['ACTIVE', 'INSTALLED', 'REMOVED', 'INCIDENT'].includes(cv.status))
      if (mine.some((cv) => cv.status === 'COMPLETED') && open.length === 0) {
        c.status = 'COMPLETED'
        c.completedAt = iso(now)
        emit(c.id, 'CampaignCompleted', 'Campanha concluída; relatório final disponível', iso(now))
        notifyCampaignOwners(c, 'Relatório final disponível', `${c.advertiserName} — ${c.title}: todos os veículos concluídos.`, '/report', iso(now))
      }
    }
  }

  paymentAlerts(now)
  catalogReminder(now)
  for (const job of jobs) job()

  for (const r of d.receivables) {
    // Quem já marcou que pagou não fica em atraso nem recebe mais avisos: falta só a confirmação do outro lado.
    if (r.status === 'PENDING' && !r.declaredPaidAt && now > Date.parse(r.dueOn) + DAY) r.status = 'OVERDUE'
    if (r.leg !== 'BRAND_TO_AGENCY' || !r.amount || r.status === 'PAID' || r.declaredPaidAt) continue
    // A marca é avisada por e-mail perto da data combinada e no próprio dia.
    const brand = d.campaigns.find((c) => c.id === r.campaignId)?.advertiserOrgId
    if (!brand) continue
    const link = `/brand/payments/pay/${r.campaignId}`
    if (!r.reminderSentAt && now >= Date.parse(r.dueOn) - 3 * DAY) {
      r.reminderSentAt = iso(now)
      notify(
        usersOfOrg(brand),
        'Pagamento próximo da data',
        `${r.campaignTitle}: ${r.amount.toFixed(2)} € até ${r.dueOn}. Aviso enviado também por e-mail.`,
        link,
        iso(now),
      )
    }
    if (!r.dueNoticeSentAt && now >= Date.parse(r.dueOn)) {
      r.dueNoticeSentAt = iso(now)
      notify(
        usersOfOrg(brand),
        'Pagamento na data de hoje',
        `${r.campaignTitle}: ${r.amount.toFixed(2)} € a transferir hoje. Aviso enviado também por e-mail.`,
        link,
        iso(now),
      )
    }
  }
}

/** 48 h antes de cada prestação, e no próprio dia, quem recebe é avisado para enviar a fatura-recibo ou o recibo verde. */
function paymentAlerts(now: number) {
  const d = getDb()
  for (const c of d.campaigns.filter((x) => ['ACTIVE', 'REMOVING', 'COMPLETED'].includes(x.status))) {
    const installed = d.cvs.filter((cv) => cv.campaignId === c.id && ['INSTALLED', 'ACTIVE', 'REMOVED', 'COMPLETED', 'INCIDENT'].includes(cv.status))
    const orgs = [...new Set(installed.map((cv) => cv.orgId))]
    installmentDates(c).forEach((dueOn, i) => {
      const at = Date.parse(`${dueOn}T08:00:00.000Z`)
      for (const orgId of orgs) {
        const asked = d.payouts.some((p) => p.campaignId === c.id && p.beneficiaryOrgId === orgId && p.installment === i + 1 && p.status !== 'REJECTED')
        if (asked) continue
        const doc = d.orgs.find((o) => o.id === orgId)?.type === 'FLEET' ? 'a fatura-recibo' : 'o recibo verde'
        const link = `${d.orgs.find((o) => o.id === orgId)?.type === 'FLEET' ? '/fleet/payments/receive' : '/driver/payments'}/${c.id}`
        const key48 = `${c.id}:${orgId}:${i + 1}:48h`
        if (now >= at - 48 * HOUR && now < at && !d.paymentAlerts.includes(key48)) {
          d.paymentAlerts.push(key48)
          notify(
            usersOfOrg(orgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER']),
            'Prepare o documento de pagamento',
            `${c.advertiserName.split(',')[0]} — ${c.title}: a partir de ${date(dueOn)} pode enviar ${doc}.`,
            link,
            iso(now),
          )
        }
        const keyDay = `${c.id}:${orgId}:${i + 1}:day`
        if (now >= at && now < at + 2 * DAY && !d.paymentAlerts.includes(keyDay)) {
          d.paymentAlerts.push(keyDay)
          notify(
            usersOfOrg(orgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER']),
            'Já pode enviar o documento de pagamento',
            `${c.advertiserName.split(',')[0]} — ${c.title}: envie ${doc} em Pagamentos. O pagamento é disponibilizado em até 5 dias úteis.`,
            link,
            iso(now),
          )
        }
      }
    })
  }
}

/** Regra interna: a cópia da lista de veículos da Uber é atualizada uma vez por mês. */
function catalogReminder(now: number) {
  const d = getDb()
  const due = Date.parse(d.catalogUpdatedAt) + 30 * DAY
  if (now < due || (d.catalogReminderAt && Date.parse(d.catalogReminderAt) >= due)) return
  d.catalogReminderAt = iso(now)
  notify(
    platformUsers('PLATFORM_ADMIN'),
    'Atualizar a lista de veículos',
    `A lista de marcas e modelos foi atualizada a ${date(d.catalogUpdatedAt)}. A regra é atualizá-la uma vez por mês.`,
    '/admin/vehicles',
    iso(now),
  )
}
