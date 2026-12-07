import type { MetaDescriptor } from 'react-router'
import { absoluteUrl, SITE } from './site'

interface SeoInput {
  /** Título da página (até ~60 caracteres). O nome do site é acrescentado no fim. */
  title: string
  /** Descrição para o resultado de pesquisa (entre 70 e 160 caracteres). */
  description: string
  /** Caminho canónico da página, por exemplo "/para-frotas". */
  path: string
  /** Imagem de partilha 1200×630 (caminho ou URL). Por omissão, a imagem padrão do site. */
  image?: string
  imageAlt?: string
  /** "website" para páginas comuns, "article" para conteúdos datados. */
  type?: 'website' | 'article'
  /** Dados estruturados (schema.org) específicos da página, além dos globais. */
  jsonLd?: Record<string, unknown>[]
}

/**
 * Meta tags completas de uma página pública: title, description, canonical, robots, Open Graph, Twitter Card
 * e JSON-LD. Usar no export `meta` de cada rota pública:
 *
 *   export const meta: Route.MetaFunction = () => seo({ title: 'Para frotas', description: '…', path: '/para-frotas' })
 */
export function seo({
  title,
  description,
  path,
  image = SITE.defaultImage,
  imageAlt = SITE.defaultImageAlt,
  type = 'website',
  jsonLd = [],
}: SeoInput): MetaDescriptor[] {
  const fullTitle = path === '/' ? `${SITE.name} — ${title}` : `${title} | ${SITE.name}`
  const url = absoluteUrl(path)
  const img = absoluteUrl(image)
  return [
    { title: fullTitle },
    { name: 'description', content: description },
    { name: 'robots', content: 'index, follow, max-image-preview:large' },
    { tagName: 'link', rel: 'canonical', href: url },
    { property: 'og:type', content: type },
    { property: 'og:site_name', content: SITE.name },
    { property: 'og:locale', content: SITE.locale },
    { property: 'og:title', content: fullTitle },
    { property: 'og:description', content: description },
    { property: 'og:url', content: url },
    { property: 'og:image', content: img },
    { property: 'og:image:width', content: '1200' },
    { property: 'og:image:height', content: '630' },
    { property: 'og:image:alt', content: imageAlt },
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:title', content: fullTitle },
    { name: 'twitter:description', content: description },
    { name: 'twitter:image', content: img },
    ...jsonLd.map((data) => ({ 'script:ld+json': data })),
  ]
}

/** Meta tags das áreas privadas e das páginas de erro: fora do Google. */
export function noIndex(title: string): MetaDescriptor[] {
  return [{ title: `${title} | ${SITE.name}` }, { name: 'robots', content: 'noindex, nofollow' }]
}

/** Dados estruturados globais do site (schema.org): a organização e o site. */
export function siteJsonLd(): Record<string, unknown>[] {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: SITE.name,
      url: absoluteUrl('/'),
      logo: absoluteUrl('/brand/app-icon-512.png'),
      slogan: SITE.tagline,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE.name,
      url: absoluteUrl('/'),
      inLanguage: SITE.language,
    },
  ]
}
