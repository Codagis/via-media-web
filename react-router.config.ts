import type { Config } from '@react-router/dev/config'
import { PUBLIC_PAGES } from './src/shared/seo/site'

/**
 * Sem servidor Node em produção (ssr: false): o build gera ficheiros estáticos.
 * - Páginas públicas (PUBLIC_PAGES): pré-renderizadas em HTML completo, com meta tags, para o Google e as redes sociais.
 * - Áreas com login: SPA, servidas pelo __spa-fallback.html (não precisam de SEO e ficam noindex).
 * O mesmo build serve o Capacitor (app), porque é estático.
 */
export default {
  appDirectory: 'src',
  ssr: false,
  prerender: [...PUBLIC_PAGES.map((p) => p.path), '/sitemap.xml', '/robots.txt', '/404'],
  routeDiscovery: { mode: 'initial' },
} satisfies Config
