import { absoluteUrl, PUBLIC_PAGES } from '@/shared/seo/site'

/** sitemap.xml gerado no build a partir de PUBLIC_PAGES (ver react-router.config.ts). */
export function loader() {
  const today = new Date().toISOString().slice(0, 10)
  const urls = PUBLIC_PAGES.map(
    (p) =>
      `  <url>\n    <loc>${absoluteUrl(p.path)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${p.changefreq}</changefreq>\n    <priority>${p.priority.toFixed(1)}</priority>\n  </url>`,
  ).join('\n')
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } })
}
