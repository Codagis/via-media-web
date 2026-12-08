import { startTransition, StrictMode } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { HydratedRouter } from 'react-router/dom'
/**
 * Arranque no browser.
 * - mock: liga o backend simulado (MSW) antes de hidratar, como no protótipo. Sai à medida que as telas ligam à API.
 * - http: API real com login pelo Keycloak (shared/auth/oidc); começa a contar o tempo sem uso da sessão.
 * A condição usa import.meta.env diretamente para o build de produção (http) não levar o código dos mocks.
 */
async function boot() {
  if ((import.meta.env.VITE_API_MODE ?? 'mock') === 'mock') {
    const [{ startMockApi }, { endpoints }, { useClock }] = await Promise.all([
      import('@/mocks/browser'),
      import('@/shared/api/endpoints'),
      import('@/shared/lib/clock'),
    ])                                                                                
    await startMockApi()
    const { now } = await endpoints.clock()
    useClock.getState().setServerNow(now)
  } else {
    const { startActivityTracking } = await import('@/shared/auth/oidc')
    startActivityTracking()
  }
  startTransition(() => {
    hydrateRoot(
      document,
      <StrictMode>
        <HydratedRouter />
      </StrictMode>,
    )
  })
}

void boot()
