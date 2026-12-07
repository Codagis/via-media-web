import { index, layout, route, type RouteConfig } from '@react-router/dev/routes'

/**
 * Mapa de rotas.
 * - Públicas (pré-renderizadas e indexadas): ver também PUBLIC_PAGES em src/shared/seo/site.ts.
 * - Privadas (SPA, noindex): dentro do layout routes/app/layout.tsx.
 */
export default [
  // Site público
  index('routes/home.tsx'),
  route('sitemap.xml', 'routes/sitemap.ts'),
  route('robots.txt', 'routes/robots.ts'),

  // Aplicação (login, cadastro e áreas por perfil)
  layout('routes/app/layout.tsx', [
    route('login', 'routes/app/login.tsx'),
    route('entrar', 'routes/app/entrar.tsx'),
    route('entrar/esqueci', 'routes/app/entrar-esqueci.tsx'),
    route('entrar/nova-senha/:token', 'routes/app/entrar-nova-senha.tsx'),
    route('auth/callback', 'routes/app/auth-callback.tsx'),
    route('cadastro', 'routes/app/cadastro.tsx'),
    route('convite/:token', 'routes/app/convite.tsx'),
    route('ativar/:token', 'routes/app/ativar.tsx'),
    route('agency/*', 'routes/app/agency.tsx'),
    route('brand/*', 'routes/app/brand.tsx'),
    route('fleet/*', 'routes/app/fleet.tsx'),
    route('driver/*', 'routes/app/driver.tsx'),
    route('installer/*', 'routes/app/installer.tsx'),
    route('admin/*', 'routes/app/admin.tsx'),
  ]),

  // Qualquer outro endereço
  route('*', 'routes/not-found.tsx'),
] satisfies RouteConfig
