import { getResponse } from 'msw'
import { audit, clearClockUndo, clearDb, getDb, loadDb, setDb, setSession, watchOtherTabs } from './db'
import { buildSeed } from './seed'
import { adminHandlers } from './handlers/admin'
import { alertHandlers } from './handlers/alerts'
import { teamHandlers } from './handlers/team'
import { campaignHandlers } from './handlers/campaign'
import { fleetHandlers, storageHandlers } from './handlers/fleet'
import { identityHandlers } from './handlers/identity'
import { installationHandlers } from './handlers/installation'
import { paymentHandlers } from './handlers/payment'
import { profileHandlers } from './handlers/profile'
import { route } from './handlers/http'
import { signupHandlers } from './handlers/signup'
import { planHandlers } from './handlers/plans'

const resetHandler = route.post(
  '/mock/reset',
  () => {
    clearDb()
    clearClockUndo()
    setSession(null)
    setDb(buildSeed())
    return { ok: true }
  },
  { auth: false },
)

const handlers = [
  resetHandler,
  ...identityHandlers,
  ...profileHandlers,
  ...signupHandlers,
  ...planHandlers,
  ...fleetHandlers,
  ...storageHandlers,
  ...campaignHandlers,
  ...installationHandlers,
  ...paymentHandlers,
  ...adminHandlers,
  ...alertHandlers,
  ...teamHandlers,
]

/**
 * Backend simulado: os pedidos reais a /api/v1 (e o upload ao storage) são resolvidos pelos handlers
 * dentro da própria página, antes de chegarem à rede. Sem Service Worker: não deixa de intercetar quando
 * o separador fica inativo e funciona também dentro do Capacitor.
 * Trocar para a midia-movel-api é só correr com VITE_API_MODE=http — o código das telas não muda.
 */
export async function startMockApi() {
  const existing = loadDb()
  if (existing) setDb(existing)
  else {
    setDb(buildSeed())
    audit('sistema', 'seed', 'database', null, { campaigns: getDb().campaigns.length, vehicles: getDb().vehicles.length })
  }
  watchOtherTabs()

  // Remove um Service Worker de mocks registado por versões anteriores desta demo.
  const regs = (await navigator.serviceWorker?.getRegistrations().catch(() => [])) ?? []
  await Promise.all(regs.filter((r) => r.active?.scriptURL.endsWith('/mockServiceWorker.js')).map((r) => r.unregister()))

  const realFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.origin === location.origin && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/mock-s3/'))) {
      const response = await getResponse(handlers, request, { baseUrl: location.origin })
      if (response) return response
    }
    return realFetch(input, init)
  }
}
