/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_MODE: 'mock' | 'http'
  readonly VITE_API_URL: string
  /** Domínio público do site, usado nas URLs canónicas, no sitemap e no Open Graph. */
  readonly VITE_SITE_URL?: string
  /** Endereço público do Keycloak, sem barra no fim (ex.: http://localhost:8180). Só no modo http. */
  readonly VITE_KEYCLOAK_URL?: string
  readonly VITE_KEYCLOAK_REALM?: string
  /** Cliente OIDC da web. O app (Capacitor) usa sempre o via-media-app. */
  readonly VITE_KEYCLOAK_CLIENT_ID?: string
  /** Chave pública do site no Cloudflare Turnstile (anti-bot do cadastro). Sem ela, o cadastro não mostra o desafio. */
  readonly VITE_TURNSTILE_SITE_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
