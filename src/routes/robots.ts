import { absoluteUrl, PRIVATE_PREFIXES } from '@/shared/seo/site'

/** robots.txt gerado no build: o site público é indexado; as áreas da aplicação não. */
export function loader() {
  const body = ['User-agent: *', 'Allow: /', ...PRIVATE_PREFIXES.map((p) => `Disallow: ${p}`), '', `Sitemap: ${absoluteUrl('/sitemap.xml')}`, ''].join('\n')
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
