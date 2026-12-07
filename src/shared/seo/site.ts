/**
 * Dados do site público e lista das páginas indexáveis.
 * Este ficheiro é lido também pelo react-router.config.ts (no build): só pode ter dados, sem imports do browser.
 */

/** Domínio público, sem barra no fim. Definido por ambiente em VITE_SITE_URL (ver .env.example). */
export const SITE_URL = (import.meta.env?.VITE_SITE_URL || 'http://localhost:5173').replace(/\/+$/, '')

export const SITE = {
  name: 'Via Media',
  tagline: 'Publicidade em movimento',
  locale: 'pt_PT',
  language: 'pt-PT',
  defaultImage: '/img/og-default.png',
  defaultImageAlt: 'Via Media — Publicidade em movimento',
  themeColor: '#04142D',
} as const

export interface PublicPage {
  /** Caminho começado por "/", sem barra no fim (exceto a home). */
  path: string
  /** Frequência de alteração sugerida ao Google no sitemap. */
  changefreq: 'daily' | 'weekly' | 'monthly' | 'yearly'
  /** Prioridade relativa no sitemap, de 0 a 1. */
  priority: number
}

/**
 * Páginas públicas: são pré-renderizadas em HTML no build e entram no sitemap.xml.
 * Ao criar uma página pública nova: registar a rota em src/routes.ts, exportar `meta` com seo() e acrescentá-la aqui.
 */
export const PUBLIC_PAGES: PublicPage[] = [{ path: '/', changefreq: 'weekly', priority: 1 }]

/** Prefixos das áreas privadas: nunca indexados (robots.txt e meta robots). */
export const PRIVATE_PREFIXES = [
  '/login',
  '/entrar',
  '/cadastro',
  '/convite',
  '/ativar',
  '/auth',
  '/agency',
  '/brand',
  '/fleet',
  '/driver',
  '/installer',
  '/admin',
  '/perfil',
]

export const absoluteUrl = (path: string) => (/^https?:\/\//.test(path) ? path : `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`)
