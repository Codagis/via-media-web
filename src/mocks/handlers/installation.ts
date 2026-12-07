import type { CapturePackage, InstallerJob, Photo, PhotoKind, User } from '@/shared/api/types'
import { applicationAngles } from '@/shared/lib/format'
import { verifyCapture } from '@/shared/native/proof'
import { audit, emit, getDb, newId, notify, notifyCampaignOwners, nowIso, nowMs, org, platformUsers, toCampaignVehicle, usersOfOrg, type CvRow } from '../db'
import { sha256Hex } from '../domain/audit'
import { haversineKm, filterAndMeasure, nearestMunicipality } from '../domain/geo'
import { reputation, startCampaignIfReady } from '../scheduler'
import { cvFor, visibleCvs } from './campaign'
import { Accepted, badRequest, conflict, find, forbidden, hasRole, isPlatform, requireRoles, route } from './http'

const INSTALLER_SITE = { lat: 38.8309, lng: -9.1685 } // WrapPro Oficina, Loures

async function dataUrlSha256(dataUrl: string): Promise<string> {
  const res = await fetch(dataUrl)
  return sha256Hex(await res.arrayBuffer())
}

/**
 * Prova de captura (9.4): nonce de uso único, assinatura do dispositivo, hash da imagem e horário do servidor.
 * Diferença grande entre captura e receção, ou GPS longe do local esperado, marca a foto para revisão.
 */
export async function acceptCaptures(
  user: User,
  packages: CapturePackage[],
  cvId: string,
  kind: PhotoKind,
  expected: { lat: number; lng: number } | null,
): Promise<Photo[]> {
  const d = getDb()
  if (!Array.isArray(packages) || !packages.length) throw badRequest('Envie as fotografias.')
  const photos: Photo[] = []
  for (const p of packages) {
    const n = d.nonces[p.nonce]
    if (!n || n.used || n.userId !== user.id) throw badRequest('Prova de captura inválida: nonce desconhecido ou já usado.')
    if (Date.parse(n.expiresAt) < nowMs()) throw badRequest('Prova de captura expirada: tire a fotografia novamente.')
    if (!(await verifyCapture(p))) throw badRequest('Assinatura do dispositivo inválida.')
    if ((await dataUrlSha256(p.imageDataUrl)) !== p.sha256) throw badRequest('O hash da imagem não corresponde ao ficheiro recebido.')
    n.used = true
    const receivedAt = nowIso()
    const reasons: string[] = []
    if (Math.abs(nowMs() - Date.parse(p.capturedAt)) > 10 * 60_000) reasons.push('Horário da captura difere mais de 10 min da receção')
    if (p.mockLocation) reasons.push('Localização simulada detetada pelo dispositivo')
    if (!p.gps) reasons.push('Sem GPS')
    else if (expected && haversineKm(p.gps, expected) > 3) reasons.push(`GPS a ${haversineKm(p.gps, expected).toFixed(1)} km do local esperado`)
    photos.push({
      id: newId(),
      campaignVehicleId: cvId,
      kind,
      angle: p.angle,
      url: p.imageDataUrl,
      sha256: p.sha256,
      capturedAt: p.capturedAt,
      receivedAt,
      gps: p.gps,
      flagged: reasons.length > 0,
      flagReasons: reasons,
      takenBy: user.name,
    })
  }
  d.photos.push(...photos)
  return photos
}

function installerJobs(user: User): InstallerJob[] {
  const d = getDb()
  if (hasRole(user, 'INSTALLER') && org(user.orgId).approval !== 'APPROVED') return []
  const jobs: InstallerJob[] = []
  // Só as campanhas das empresas de publicidade e marcas para quem o instalador trabalha.
  const agencies = hasRole(user, 'INSTALLER') ? new Set(org(user.orgId).installerFor ?? []) : null
  const campaignOf = (cv: CvRow) => d.campaigns.find((c) => c.id === cv.campaignId)!
  const pick = (cv: CvRow) => {
    const c = campaignOf(cv)
    return {
      id: c.id,
      agencyOrgId: c.agencyOrgId,
      agencyName: c.agencyName,
      title: c.title,
      advertiserName: c.advertiserName,
      applicationTypes: c.applicationTypes,
      interiorItems: c.interiorItems,
      vinylSize: c.vinylSize,
      brandColor: c.brandColor,
      logoUrl: c.logoUrl,
      conditions: c.conditions,
      installRules: c.installRules,
      damagePolicy: c.damagePolicy,
      removalConditions: c.removalConditions,
      claimDays: c.claimDays,
    }
  }
  for (const cv of d.cvs) {
    const c = campaignOf(cv)
    if (agencies && !agencies.has(c.agencyOrgId)) continue
    // O carro aparece ao instalador 24 h antes, com o lembrete; a baixa fica nos concluídos enquanto a campanha decorre.
    const recorded = ['INSTALLED', 'REJECTED_DAMAGE', 'NO_SHOW'].includes(cv.status) || (cv.status === 'ACTIVE' && !!cv.installedAt)
    if (cv.status === 'FINAL_CONFIRMED' || (recorded && ['INSTALLING', 'ACTIVE'].includes(c.status)))
      jobs.push({
        id: `install-${cv.id}`,
        type: 'INSTALL',
        campaignVehicle: { ...toCampaignVehicle(cv), driverName: cv.driverName },
        campaign: pick(cv),
        scheduled: cv.slot,
        photos: d.photos.filter((p) => p.campaignVehicleId === cv.id),
        done: cv.status !== 'FINAL_CONFIRMED',
      })
    if (c.removal && c.removalByInstaller && c.status === 'REMOVING' && ['ACTIVE', 'REMOVED'].includes(cv.status))
      jobs.push({
        id: `removal-${cv.id}`,
        type: 'REMOVAL',
        campaignVehicle: toCampaignVehicle(cv),
        campaign: pick(cv),
        scheduled: c.removal,
        photos: d.photos.filter((p) => p.campaignVehicleId === cv.id),
        done: cv.status === 'REMOVED',
      })
  }
  return jobs.sort(
    (a, b) => Number(a.done) - Number(b.done) || `${a.scheduled.date}${a.scheduled.time}`.localeCompare(`${b.scheduled.date}${b.scheduled.time}`),
  )
}

/** O carro está à espera do instalador? */
function awaitingInstaller(cvId: string) {
  const d = getDb()
  const cv = find(d.cvs, cvId)
  if (cv.status !== 'FINAL_CONFIRMED') throw conflict('Este veículo não está à espera de instalação.')
  return { cv, c: find(d.campaigns, cv.campaignId) }
}

export const installationHandlers = [
  route.post('/captures/nonce', ({ user }) => {
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
    const expiresAt = new Date(nowMs() + 5 * 60_000).toISOString()
    getDb().nonces[nonce] = { expiresAt, used: false, userId: user.id }
    return { nonce, expiresAt }
  }),

  route.get('/installer/jobs', ({ user }) => {
    requireRoles(user, 'INSTALLER', 'PLATFORM_ADMIN', 'PLATFORM_OPS')
    return installerJobs(user)
  }),

  /** Fotos antes da aplicação, só do local marcado na campanha. Tiradas pelo instalador, na hora. */
  route.post('/installations/:id/before', async ({ user, params, body }) => {
    requireRoles(user, 'INSTALLER', 'PLATFORM_ADMIN')
    const { cv, c } = awaitingInstaller(params.id)
    const angles = new Set((body.photos as CapturePackage[]).map((p) => p.angle))
    if (applicationAngles(c.applicationTypes).some((a) => !angles.has(a))) throw badRequest('Faltam fotografias do local da aplicação.')
    const photos = await acceptCaptures(user, body.photos, cv.id, 'PRE_INSTALL', INSTALLER_SITE)
    audit(user.name, 'installation.before_photos', `campaign_vehicle/${cv.id}`, null, { photos: photos.length })
    return toCampaignVehicle(cv)
  }),

  /** Cada dano tem a sua descrição e a sua foto. Estes registos só seguem para a empresa de publicidade. */
  route.post('/installations/:id/damage', async ({ user, params, body }) => {
    requireRoles(user, 'INSTALLER', 'PLATFORM_ADMIN')
    const { cv, c } = awaitingInstaller(params.id)
    const note = String(body.note ?? '').trim()
    if (note.length < 3) throw badRequest('Descreva o dano encontrado.')
    const [photo] = await acceptCaptures(user, body.photos, cv.id, 'DAMAGE', null)
    cv.damages = [...cv.damages, { id: newId(), note, photoUrl: photo.url, at: nowIso(), by: user.name }]
    emit(c.id, 'DamageNoted', `${cv.plate}: dano registado antes da aplicação (${note})`)
    notify(usersOfOrg(c.agencyOrgId), 'Dano registado na instalação', `${cv.plate}: ${note}.`, `/agency/campaigns/${c.id}`)
    audit(user.name, 'installation.damage', `campaign_vehicle/${cv.id}`, null, { note })
    return toCampaignVehicle(cv)
  }),

  route.post('/installations/:id/reject-damage', ({ user, params }) => {
    requireRoles(user, 'INSTALLER', 'PLATFORM_ADMIN')
    const { cv, c } = awaitingInstaller(params.id)
    if (!cv.damages.length) throw badRequest('Registe o dano com descrição e foto antes de recusar a aplicação.')
    cv.status = 'REJECTED_DAMAGE'
    cv.statusChangedAt = nowIso()
    c.vehiclesConfirmed = Math.max(0, c.vehiclesConfirmed - 1)
    emit(c.id, 'InstallationRejected', `${cv.plate}: não instalado por dano na área de aplicação`)
    notify(
      [...usersOfOrg(cv.orgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER']), ...(cv.driverId ? [cv.driverId] : [])],
      'Vinil não aplicado',
      `${cv.plate}: o vinil não foi aplicado. A empresa de publicidade dá seguimento.`,
      null,
    )
    notify(platformUsers('PLATFORM_OPS'), 'Instalação recusada por dano', `${cv.plate} em ${c.title}. Avaliar substituição.`, '/admin/operation')
    audit(user.name, 'installation.reject_damage', `campaign_vehicle/${cv.id}`, { status: 'FINAL_CONFIRMED' }, { status: 'REJECTED_DAMAGE' })
    startCampaignIfReady(c)
    return toCampaignVehicle(cv)
  }),

  /** O carro não apareceu: o instalador dá baixa, e a vaga deixa de contar. */
  route.post('/installations/:id/no-show', ({ user, params }) => {
    requireRoles(user, 'INSTALLER', 'PLATFORM_ADMIN')
    const { cv, c } = awaitingInstaller(params.id)
    cv.status = 'NO_SHOW'
    cv.statusChangedAt = nowIso()
    c.vehiclesConfirmed = Math.max(0, c.vehiclesConfirmed - 1)
    reputation(cv.orgId, -8, `Não compareceu à instalação em ${c.title} (${cv.plate})`, nowMs())
    emit(c.id, 'NoShow', `${cv.plate}: não compareceu à instalação.`)
    notifyCampaignOwners(c, 'Ausência registada', `${c.advertiserName} — ${c.title}: um veículo não compareceu à instalação.`)
    notify(
      usersOfOrg(cv.orgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER']),
      'Falta à instalação',
      `${cv.plate} não compareceu à instalação de "${c.title}".`,
      null,
    )
    audit(user.name, 'installation.no_show', `campaign_vehicle/${cv.id}`, { status: 'FINAL_CONFIRMED' }, { status: 'NO_SHOW' })
    startCampaignIfReady(c)
    return toCampaignVehicle(cv)
  }),

  route.post('/installations/:id/complete', async ({ user, params, body }) => {
    requireRoles(user, 'INSTALLER', 'PLATFORM_ADMIN')
    const { cv, c } = awaitingInstaller(params.id)
    if (cv.damages.length && c.damagePolicy !== 'INSTALLER_DECIDES')
      throw conflict('A política desta campanha é não aplicar o vinil em áreas com dano.', 'DAMAGE_POLICY')
    const checklist = (body.checklist ?? {}) as Record<string, boolean>
    const required = ['clean', 'matches', 'size', ...c.installRules.map((_, i) => `rule${i}`)]
    if (!required.every((k) => checklist[k])) throw badRequest('Complete a verificação antes de confirmar.')
    if (!getDb().photos.some((p) => p.campaignVehicleId === cv.id && p.kind === 'PRE_INSTALL'))
      throw badRequest('Tire primeiro as fotografias antes da instalação.')
    const angles = new Set(((body.photos as CapturePackage[]) ?? []).map((p) => p.angle))
    if (applicationAngles(c.applicationTypes).some((a) => !angles.has(a))) throw badRequest('Faltam fotografias depois da instalação.')
    await acceptCaptures(user, body.photos, cv.id, 'POST_INSTALL', INSTALLER_SITE)
    cv.status = 'INSTALLED'
    cv.installedAt = nowIso()
    cv.statusChangedAt = nowIso()
    emit(c.id, 'VinylInstalled', `Vinil instalado em ${cv.plate}`)
    notifyCampaignOwners(c, 'Vinil instalado', `${c.title}: vinil aplicado e fotografado (${'VM-' + cv.id.slice(-5).toUpperCase()}).`)
    notify(
      [...usersOfOrg(cv.orgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER']), ...(cv.driverId ? [cv.driverId] : [])],
      'Instalação concluída',
      `${cv.plate}: vinil de ${c.advertiserName} aplicado. Mantenha a app com localização ativa.`,
      null,
    )
    audit(user.name, 'installation.complete', `campaign_vehicle/${cv.id}`, { status: 'FINAL_CONFIRMED' }, { status: 'INSTALLED' })
    startCampaignIfReady(c)
    return toCampaignVehicle(cv)
  }),

  route.post('/removals/:id/complete', async ({ user, params, body }) => {
    requireRoles(user, 'INSTALLER', 'PLATFORM_ADMIN')
    const d = getDb()
    const cv = find(d.cvs, params.id)
    const c = find(d.campaigns, cv.campaignId)
    if (cv.status !== 'ACTIVE' || c.status !== 'REMOVING') throw conflict('Este veículo não tem remoção pendente.')
    const before = (body.before as CapturePackage[]) ?? []
    const after = (body.after as CapturePackage[]) ?? []
    if (!before.length || after.length < 2) throw badRequest('Tire fotografias antes (1+) e depois (2+) da remoção.')
    await acceptCaptures(user, before, cv.id, 'PRE_REMOVAL', INSTALLER_SITE)
    await acceptCaptures(user, after, cv.id, 'POST_REMOVAL', INSTALLER_SITE)
    cv.status = 'REMOVED'
    cv.removedAt = nowIso()
    cv.claimDeadline = c.claimDays ? new Date(nowMs() + c.claimDays * 86_400_000).toISOString() : null
    cv.statusChangedAt = nowIso()
    emit(c.id, 'VinylRemoved', `Vinil removido de ${cv.plate}${cv.claimDeadline ? `; prazo de reclamação até ${cv.claimDeadline.slice(0, 10)}` : ''}`)
    notify(
      [...usersOfOrg(cv.orgId, ['FLEET_MANAGER', 'INDEPENDENT_DRIVER']), ...(cv.driverId ? [cv.driverId] : [])],
      'Vinil removido',
      `${cv.plate}: remoção concluída e fotografada.${cv.claimDeadline ? ` Pode reclamar até ${cv.claimDeadline.slice(0, 10)}.` : ''}`,
      null,
    )
    audit(user.name, 'removal.complete', `campaign_vehicle/${cv.id}`, { status: 'ACTIVE' }, { status: 'REMOVED' })
    return toCampaignVehicle(cv)
  }),

  route.get('/photos', ({ user, url }) => {
    const id = url.searchParams.get('campaignVehicleId')!
    if (hasRole(user, 'ADVERTISER_USER')) throw forbidden()
    if (!hasRole(user, 'INSTALLER') && !isPlatform(user)) cvFor(user, id)
    return getDb().photos.filter((p) => p.campaignVehicleId === id)
  }),

  // --- incidentes -----------------------------------------------------------------------------------
  route.get('/incidents', ({ user }) => {
    if (hasRole(user, 'ADVERTISER_USER')) throw forbidden()
    const d = getDb()
    if (isPlatform(user)) return d.incidents
    const ids = new Set(visibleCvs(user).map((cv) => cv.id))
    return d.incidents.filter((i) => ids.has(i.campaignVehicleId))
  }),

  route.post('/incidents', ({ user, body }) => {
    if (!hasRole(user, 'FLEET_MANAGER', 'FLEET_DRIVER', 'INDEPENDENT_DRIVER', 'INSTALLER', 'PLATFORM_ADMIN')) throw forbidden()
    const d = getDb()
    const cv = hasRole(user, 'INSTALLER') ? find(d.cvs, body.campaignVehicleId) : cvFor(user, body.campaignVehicleId)
    if (!String(body.description ?? '').trim()) throw badRequest('Descreva o incidente.')
    const c = find(d.campaigns, cv.campaignId)
    const inc = {
      id: newId(),
      campaignVehicleId: cv.id,
      plate: cv.plate,
      campaignTitle: c.title,
      reporterName: user.name,
      type: body.type,
      description: body.description,
      status: 'OPEN' as const,
      createdAt: nowIso(),
    }
    d.incidents.push(inc)
    if (['ACIDENTE', 'IMOBILIZACAO', 'AVARIA'].includes(body.type) && cv.status === 'ACTIVE') {
      cv.status = 'INCIDENT'
      cv.statusChangedAt = nowIso()
    }
    emit(c.id, 'IncidentReported', `${cv.plate}: incidente comunicado`)
    notify(platformUsers('PLATFORM_OPS'), 'Novo incidente', `${cv.plate} — ${c.title}: ${body.description}`, '/admin/problems?tab=i')
    audit(user.name, 'incident.create', `incident/${inc.id}`, null, { type: inc.type })
    return inc
  }),

  // --- geolocalização ------------------------------------------------------------------------------
  route.get('/tracking/me', ({ user }) => trackingStatus(user)),

  route.post('/tracking/consent', ({ user, body }) => {
    const d = getDb()
    d.tracking[user.id] = { ...(d.tracking[user.id] ?? emptyTracking()), consent: !!body.consent }
    audit(user.name, body.consent ? 'tracking.consent_given' : 'tracking.consent_revoked', `user/${user.id}`, null, null)
    const status = trackingStatus(user)
    // Localização desligada a meio de uma campanha: os km deixam de contar. O motorista, a frota e a Via Media são avisados.
    if (!body.consent && status.activeCampaignVehicleId) {
      const cv = find(d.cvs, status.activeCampaignVehicleId)
      notify(
        [user.id],
        'Localização desligada',
        `${status.activeCampaignTitle}: com a localização desligada, os quilómetros deixam de contar. Volte a ligá-la em GPS.`,
        '/driver/tracking',
      )
      if (org(cv.orgId).type === 'FLEET')
        notify(
          usersOfOrg(cv.orgId, ['FLEET_MANAGER']),
          'Localização desligada',
          `${user.name} (${cv.plate}) desligou a localização durante a campanha ${status.activeCampaignTitle}.`,
          '/fleet/drivers',
        )
      notify(
        platformUsers('PLATFORM_OPS'),
        'Localização desligada',
        `${user.name} (${cv.plate}) desligou a localização durante a campanha ${status.activeCampaignTitle}.`,
        '/admin/operation',
      )
    }
    return status
  }),

  route.post('/tracking/batch', ({ user, body }) => {
    const d = getDb()
    const status = trackingStatus(user)
    if (!status.consent) throw conflict('Sem consentimento para geolocalização.', 'NO_CONSENT')
    if (!status.activeCampaignVehicleId) throw conflict('O rastreamento só acontece durante uma campanha ativa.', 'NO_ACTIVE_CAMPAIGN')
    const points = (body.points ?? []).slice(0, 100)
    const row = d.tracking[user.id]
    const cv = find(d.cvs, status.activeCampaignVehicleId)
    const prev = row.lastPoint ? { ...row.lastPoint, speedKmh: null, accuracyM: 5 } : null
    const { accepted, km, rejected } = filterAndMeasure(points, prev)
    const today = new Date(nowMs()).toISOString().slice(0, 10)
    cv.dailyKm[today] = Math.round(((cv.dailyKm[today] ?? 0) + km) * 100) / 100
    if (accepted.length) {
      const last = accepted[accepted.length - 1]
      const city = nearestMunicipality(last)
      cv.cityKm[city] = Math.round(((cv.cityKm[city] ?? 0) + km) * 100) / 100
      cv.lastPos = { lat: last.lat, lng: last.lng, at: last.recordedAt }
      row.lastPoint = { lat: last.lat, lng: last.lng, recordedAt: last.recordedAt }
    }
    row.acceptedPoints += accepted.length
    for (const [k, v] of Object.entries(rejected))
      if (v) {
        row.rejectedPoints += v
        row.rejectedReasons[k] = (row.rejectedReasons[k] ?? 0) + v
      }
    row.lastBatchAt = nowIso()
    return new Accepted({ accepted: accepted.length, rejected, km })
  }),
]

function emptyTracking() {
  return { consent: false, lastPoint: null, acceptedPoints: 0, rejectedPoints: 0, rejectedReasons: {}, lastBatchAt: null }
}

export function trackingStatus(user: User) {
  const d = getDb()
  if (!hasRole(user, 'FLEET_DRIVER', 'INDEPENDENT_DRIVER')) throw forbidden()
  const row = d.tracking[user.id] ?? (d.tracking[user.id] = emptyTracking())
  const cv = d.cvs.find((x) => x.driverId === user.id && x.status === 'ACTIVE')
  const c = cv ? d.campaigns.find((x) => x.id === cv.campaignId) : null
  const today = new Date(nowMs()).toISOString().slice(0, 10)
  return {
    consent: row.consent,
    trackingAllowed: !!cv && row.consent,
    activeCampaignVehicleId: cv?.id ?? null,
    activeCampaignTitle: c ? `${c.advertiserName.split(',')[0]} — ${c.title}` : null,
    kmToday: Math.round((cv?.dailyKm[today] ?? 0) * 10) / 10,
    kmTotal: Math.round(cv ? Object.values(cv.dailyKm).reduce((s, k) => s + k, 0) : 0),
    lastBatchAt: row.lastBatchAt,
    acceptedPoints: row.acceptedPoints,
    rejectedPoints: row.rejectedPoints,
    rejectedReasons: row.rejectedReasons,
  }
}
