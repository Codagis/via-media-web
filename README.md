# Via Media — Front-end

Site público e aplicação da Via Media: agência, marca, frota, motorista, instalador e backoffice.
É um projeto à parte do protótipo (`via-media-prototipo`), que fica como referência e não é alterado.
As telas e o estilo vieram de uma cópia do protótipo.

- **Histórias:** [`via-media-ms/Docs/HISTORIAS_POR_TELA.md`](../via-media-ms/Docs/HISTORIAS_POR_TELA.md) (RNF-01 = este projeto)
- **Normas de front:** [`NORMAS_FRONT.md`](NORMAS_FRONT.md)
- **Padrão de páginas:** [`Docs/PADRAO_DE_PAGINAS.md`](Docs/PADRAO_DE_PAGINAS.md)
- **Modelo de pull request:** [`Docs/MODELO_PULL_REQUEST.md`](Docs/MODELO_PULL_REQUEST.md)

## Stack

| Item        | Ferramenta                                                                                           |
| ----------- | ---------------------------------------------------------------------------------------------------- |
| Base        | React 19 + TypeScript + Vite 8                                                                       |
| Rotas e SEO | React Router 8 em **modo framework**: páginas públicas pré-renderizadas (SSG), áreas privadas em SPA |
| Dados       | TanStack Query, React Hook Form + Zod, Zustand                                                       |
| Estilo      | Tailwind CSS 4 (tokens da marca em `src/styles.css`)                                                 |
| Mapa        | MapLibre GL 5                                                                                        |
| App         | Capacitor 9 (câmara e GPS), a partir do mesmo build                                                  |
| Mocks       | MSW (modo `mock`), saem à medida que cada tela liga à API                                            |

## Como correr

Requer **Node 22.22 ou mais recente**.

```bash
npm install
npm run dev          # http://localhost:5173 — backend simulado no browser (mock)
npm run dev:http     # http://localhost:5173 — API real (via-media-ms em localhost:8080, pelo proxy /api)
npm run build        # build de produção (API real) em build/client
npm run preview      # serve o build em http://localhost:5181 com as mesmas regras do nginx
npm run build:demo   # build de demonstração com o backend simulado
npm run typecheck && npm run lint && npm test
```

### Ambiente completo (API, base, Keycloak, Mailpit e este front-end)

Com os dois repositórios na mesma pasta (`via-media-ms` e `via-media-web`), no `via-media-ms`:

```powershell
docker compose --profile app up -d --build
```

O front-end fica em http://localhost:5173 (imagem do `Dockerfile` deste projeto: build em modo `http` e nginx
com `deploy/nginx.local.conf`, que envia `/api` para a API). Arranque e variáveis no README do `via-media-ms`.
Para desenvolver com recarga automática: `docker compose stop web` no `via-media-ms` e `npm run dev:http` aqui
(a porta 5173 é a que o Keycloak e o CORS da API aceitam).

### Modos e variáveis (`.env.*`)

| Ficheiro           | Usado por            | API  |
| ------------------ | -------------------- | ---- |
| `.env.development` | `npm run dev`        | mock |
| `.env.http`        | `npm run dev:http`   | real |
| `.env.production`  | `npm run build`      | real |
| `.env.demo`        | `npm run build:demo` | mock |

As variáveis (`VITE_API_MODE`, `VITE_API_URL`, `VITE_SITE_URL`, `VITE_KEYCLOAK_*`) estão descritas em `.env.example`.
São todas públicas, porque vão para o browser: **nunca** pôr segredos nelas.

> ⚠️ **`VITE_SITE_URL` em `.env.production` está como `https://viamedia.pt`.** Trocar pelo domínio definitivo
> antes de publicar: é usado no canonical, no sitemap, no robots.txt e no Open Graph.

## Login (API real)

Em modo `http` o login é feito no Keycloak (OIDC, Authorization Code com PKCE S256), em
`src/shared/auth/oidc.ts`, sem bibliotecas extra:

- `/login` e `/entrar` mandam para o Keycloak; o regresso é em `/auth/callback`, que troca o código pelos
  tokens e abre a área do papel da pessoa (`homePath`) ou a página que ela tentou abrir.
- Os tokens ficam **só em memória**. Ao recarregar a página, a sessão do Keycloak devolve um token novo sem pedir
  a palavra-passe. No `sessionStorage` fica apenas o pedido de login em curso (`state` e `code_verifier`).
- O token de acesso (5 min) é renovado antes de expirar, no pedido seguinte à API. Ao fim de 30 minutos sem
  interação a renovação deixa de ser feita e a sessão termina; o Keycloak termina-a de qualquer forma ao
  fim de 10 horas.
- Erros da API: `invalid_token` → uma renovação e, se falhar, sessão terminada; `account_not_provisioned` e
  `account_suspended` → saída com aviso em `/login?motivo=…`; `mfa_required` → novo login com o segundo
  fator; `account_blocked` → página de conta bloqueada.
- "Terminar sessão" termina também a sessão no Keycloak.
- O app (Capacitor) usa o cliente `via-media-app`.

## Cliente da API

Todos os pedidos passam por `src/shared/api/client.ts` (`api.get/post/put/del`), que junta o token, trata a
sessão e transforma as respostas de erro em `ApiError`.

- **Idempotência:** nas operações de dinheiro e de reserva, marque o pedido com `{ idempotent: true }`. O cliente
  gera a `Idempotency-Key`, e a mesma chave segue se o pedido for repetido. Quando a operação tem uma
  identidade natural, use `{ idempotencyKey: 'rcv-<id>' }`.
- **Paginação:** `api.page<T>(caminho, { page, size, ...filtros })` envia `page` (desde 0) e `size` (1 a 100, 20 por
  omissão) e devolve `Page<T>` no formato da API (`content`, `page`, `size`, `totalElements`, `totalPages`).
- **Erros:** `src/shared/api/errors.ts` tem o mapa dos `code` da API para mensagens em PT-PT, usado pelo
  `toast.fromError` e pelo `ErrorBox`. Nos erros 400, `error.fieldErrors` traz a mensagem de cada campo (vem em
  `fields`), para mostrar com `<Field error={errors.email}>`.

## Estrutura

```
src/
├── root.tsx              documento HTML (lang pt-PT), providers e página de erro
├── entry.client.tsx      arranque no browser (mocks ou contagem de atividade da sessão)
├── routes.ts             mapa de rotas
├── routes/
│   ├── home.tsx          meta de SEO da página inicial (pré-renderizada) + pages/public/home
│   ├── sitemap.ts        /sitemap.xml gerado no build
│   ├── robots.ts         /robots.txt gerado no build
│   ├── not-found.tsx     404 (pré-renderizada em /404) + pages/public/not-found
│   └── app/              rotas da aplicação: login, cadastro e uma por área (noindex)
├── pages/<página>/       uma pasta por página: index.tsx, container.ts, style.css (ver Docs/PADRAO_DE_PAGINAS.md)
│   └── <área>/<página>/  páginas de cada área: public, agency, brand, fleet, driver, installer, admin, common
├── layouts/<área>/       menu e sub-rotas de cada área (mesmo padrão)
├── components/           componentes reutilizados por várias páginas
├── shared/
│   ├── seo/              seo(), noIndex(), PUBLIC_PAGES e dados do site
│   ├── api/              cliente HTTP único, endpoints e tipos
│   ├── auth/             login OIDC, sessão e guarda por perfil
│   ├── ui/ lib/ map/ native/
└── mocks/                backend simulado (MSW)
```

## SEO

- **Páginas públicas** são **pré-renderizadas em HTML no build**. O Google e as redes sociais recebem o texto e
  as meta tags sem precisar de JavaScript.
- **Áreas da aplicação** são SPA e ficam **fora do Google**, com três proteções:
  - `meta robots noindex`;
  - cabeçalho `X-Robots-Tag` no servidor;
  - `Disallow` no `robots.txt`.
- O `sitemap.xml` e o `robots.txt` são gerados no build a partir de `src/shared/seo/site.ts`.
- **Endereço inexistente:** página 404 com o código HTTP 404 real, dado pelo servidor.

### Criar uma página pública nova

1. Criar a rota em `src/routes/` (por exemplo `para-frotas.tsx`) com `export const meta = () => seo({ title, description, path })`.
2. Registá-la em `src/routes.ts`.
3. Acrescentá-la a `PUBLIC_PAGES` em `src/shared/seo/site.ts`. Isto a pré-renderiza e a coloca no sitemap.
4. Confirmar com `npm run build`: em `build/client/<caminho>/index.html` deve aparecer o texto e as meta tags.

### Verificação feita (build de produção, Lighthouse em telemóvel)

| Categoria      | Resultado                                          |
| -------------- | -------------------------------------------------- |
| Performance    | 100 (LCP 1,2 s, CLS 0)                             |
| Acessibilidade | 100                                                |
| SEO            | 100                                                |
| Boas práticas  | 96 (só os 404 da API, ausente na pré-visualização) |

## Deploy

- **Servidor:** `npm run build` gera ficheiros estáticos em `build/client`, sem servidor Node.
- **Configuração:** em [`deploy/nginx.conf`](deploy/nginx.conf), que inclui:
  - o proxy `/api` para a via-media-ms;
  - a cache dos assets;
  - o `noindex` das áreas privadas;
  - o 404 real;
  - o redirecionamento 301 para o domínio canónico.
- **Depois de publicar:**
  1. registar o domínio no **Google Search Console**;
  2. enviar o `sitemap.xml`;
  3. testar a pré-visualização de um link no WhatsApp.

## App (Capacitor)

`npm run cap:sync` faz o build e copia `build/client` para os projetos nativos. A primeira vez é preciso
adicionar as plataformas:

```bash
npx cap add android
npx cap add ios
```

No app não há site público: a página inicial abre direto o login.

## Pendências conhecidas

- **Domínio:** definir o domínio definitivo (`VITE_SITE_URL`) e o do Keycloak (`VITE_KEYCLOAK_URL`).
- **`npm audit`:**
  - `zod` 3 tem um alerta: passar a zod 4 exige `@hookform/resolvers` 5 e rever os esquemas das telas;
  - `tar` vem do `@capacitor/cli` (ferramenta de build, não vai para o browser).
- **Páginas públicas:** só existe a página inicial. As páginas por público (agências, frotas, motoristas),
  planos, perguntas frequentes, termos e privacidade ainda não têm história.
- **Ficheiros grandes:** `ReportPage` (~1 MB) e o mapa devem ficar mais leves; o relatório em PDF pode carregar
  a biblioteca só quando for pedido.
