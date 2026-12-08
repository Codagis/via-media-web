import '@fontsource-variable/inter'
import './styles.css'
import { useEffect, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { isRouteErrorResponse, Link, Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router'
import type { Route } from './+types/root'
import { ApiError } from '@/shared/api/client'
import { SessionWatcher } from '@/shared/auth/session'
import { SITE } from '@/shared/seo/site'
import { ConfirmHost, Toaster } from '@/shared/ui/feedback'
import { Loading, Logo } from '@/shared/ui/kit'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (count, e) => !(e instanceof ApiError && e.status < 500) && count < 2,
    },
  },
})

export const links: Route.LinksFunction = () => [
  { rel: 'icon', type: 'image/png', href: '/img/favicon-64.png' },
  { rel: 'apple-touch-icon', href: '/img/app-icon-192.png' },
]

/** Documento HTML comum a todas as páginas. As meta tags de cada página vêm do export `meta` da rota. */
export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang={SITE.language}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content={SITE.themeColor} />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  )
}

/**
 * Na demonstração (modo mock), os dados são partilhados pelos separadores: quando outro separador muda alguma
 * coisa, este volta a pedir o que está no ecrã. O nome do evento vem de src/mocks/db.ts.
 */
function useOtherTabsRefresh() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void queryClient.invalidateQueries(), 250)
    }
    window.addEventListener('vm-mock-db-changed', refresh)
    return () => {
      window.removeEventListener('vm-mock-db-changed', refresh)
      clearTimeout(timer)
    }
  }, [])
}

export default function App() {
  useOtherTabsRefresh()
  return (
    <QueryClientProvider client={queryClient}>
      <SessionWatcher />
      <Outlet />
      <Toaster />
      <ConfirmHost />
    </QueryClientProvider>
  )
}

/** Mostrado nas áreas SPA enquanto o JavaScript carrega. */
export function HydrateFallback() {
  return <Loading />
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404
  return (
    <main className="grid min-h-dvh place-items-center bg-surface px-6">
      <div className="max-w-md text-center">
        <Logo className="mx-auto mb-8 h-9 w-auto" />
        <h1 className="text-2xl font-bold text-navy">{notFound ? 'Página não encontrada' : 'Ocorreu um erro'}</h1>
        <p className="mt-2 text-muted">{notFound ? 'O endereço não existe ou foi alterado.' : 'Tente novamente dentro de instantes.'}</p>
        <Link to="/" className="mt-6 inline-block font-semibold text-electric">
          Voltar ao início
        </Link>
      </div>
    </main>
  )
}
