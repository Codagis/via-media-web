/**
 * Servidor de pré-visualização do build (npm run preview), com as mesmas regras do deploy/nginx.conf:
 * 1. ficheiro existente → serve o ficheiro;
 * 2. página pré-renderizada (pasta/index.html) → serve o HTML;
 * 3. área da aplicação (PRIVATE_PREFIXES) → __spa-fallback.html, com X-Robots-Tag: noindex;
 * 4. resto → 404/index.html com o código HTTP 404.
 * Uso: npm run build && npm run preview  (porta 5181, ou PORT=xxxx)
 */
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'

const ROOT = join(import.meta.dirname, '..', 'build', 'client')
const PORT = Number(process.env.PORT ?? 5181)
const PRIVATE = ['/login', '/entrar', '/cadastro', '/convite', '/ativar', '/auth', '/agency', '/brand', '/fleet', '/driver', '/installer', '/admin', '/perfil']
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.data': 'text/x-script',
}

const isFile = (p) => existsSync(p) && statSync(p).isFile()

function send(res, file, status = 200, headers = {}) {
  res.writeHead(status, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', ...headers })
  createReadStream(file).pipe(res)
}

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  const file = normalize(join(ROOT, path))
  if (!file.startsWith(ROOT)) return send(res, join(ROOT, '404', 'index.html'), 404)
  if (isFile(file)) return send(res, file)
  if (isFile(join(file, 'index.html'))) return send(res, join(file, 'index.html'))
  if (PRIVATE.some((p) => path === p || path.startsWith(p + '/')))
    return send(res, join(ROOT, '__spa-fallback.html'), 200, { 'X-Robots-Tag': 'noindex, nofollow' })
  return send(res, join(ROOT, '404', 'index.html'), 404)
}).listen(PORT, () => console.log(`Pré-visualização do build em http://localhost:${PORT}`))
