# Normas de Desenvolvimento — Via Media Front-end

Complementa as [normas da API](../via-media-ms/Docs/NORMAS_DE_DESENVOLVIMENTO.md): Git (branches e commits)
vale igual. Aqui ficam só as regras do front-end. O PR é aberto com o modelo em
[Docs/MODELO_PULL_REQUEST.md](Docs/MODELO_PULL_REQUEST.md).

## 1. Organização

- **Páginas:** uma pasta por página em `src/pages/` (ex.: `pages/login`, `pages/agency/campaigns`), sempre com
  `index.tsx` (HTML), `container.ts` (estados e funções) e `style.css` (estilo próprio). Regras completas em
  [Docs/PADRAO_DE_PAGINAS.md](Docs/PADRAO_DE_PAGINAS.md).
- **Layouts das áreas:** em `src/layouts/<área>/`, no mesmo padrão; têm o menu e as sub-rotas (`<Routes>`).
- **Componentes reutilizados:** em `src/components/` (`common` para várias áreas, `<área>` para várias páginas
  de uma área). Uma página não importa de outra página.
- **Código base:** em `src/shared/` (API, sessão, kit de UI, lib, mapa, SEO).
- **Rotas:** registadas em `src/routes.ts`.
  - Uma rota pública tem um ficheiro em `src/routes/` com o `meta` de SEO, que reexporta a página.
  - Uma área privada tem um ficheiro em `src/routes/app/`, que usa `AreaGate` e o layout da área.
- **Alias:** `@/` aponta para `src/`.

## 2. SEO e páginas públicas

- **Meta tags:** toda a página pública exporta `meta` com `seo({ title, description, path })`:
  - `title` com até ~60 caracteres;
  - `description` entre 70 e 160 caracteres;
  - **um `h1` por página**, com os títulos em hierarquia (`h2`, `h3`).
- **Registo:** toda a página pública entra em `PUBLIC_PAGES`, para ser pré-renderizada e entrar no sitemap.
- **Sem dados de API no HTML:** páginas públicas não dependem de dados da API no HTML. O conteúdo indexável é
  estático; o que é do utilizador (ex.: "A minha área") aparece só depois de carregar.
- **Imagens:** `<img>` sempre com `alt`, `width` e `height`, para não mexer o layout. Formato AVIF com WebP de
  reserva (`<picture>`, como no `Logo` do kit); PNG só para a imagem de partilha (OG) e ícones. Abaixo da dobra,
  `loading="lazy"`. Para gerar as versões: `sharp` (`.avif({ quality: 70 })` e `.webp({ quality: 90 })`).
- **Ficheiros públicos:** imagens em `public/img/` (servidas em `/img/...`). Nunca dentro de uma pasta com o
  nome de uma área privada (ex.: `/brand/...`): o servidor responderia com a SPA e o robots.txt bloquearia a
  imagem de partilha.
- **Contraste:** cor de texto sobre fundo com pelo menos 4.5:1. Botões com fundo `bg-royal` (não `bg-electric`)
  quando o texto é branco e pequeno.
- **Áreas privadas:** ficam sempre `noindex`, porque herdam o meta de `routes/app/layout.tsx`. Um prefixo novo
  entra em `PRIVATE_PREFIXES`, em `scripts/preview.mjs` e em `deploy/nginx.conf`.
- **Antes do PR:** uma página pública nova ou alterada só vai para PR com `npm run build` a gerar o HTML com o
  texto e com o Lighthouse em telemóvel com SEO ≥ 95 e Performance ≥ 90.

## 3. Dados e API

- **Pedidos:** todo pedido passa por `shared/api` (cliente único e `endpoints`). Nunca usar `fetch` direto
  nas telas.
- **Leitura:** com TanStack Query, com as chaves em `qk`.
- **Escrita:** `useMutation` e depois invalidar as chaves afetadas.
- **Idempotência:** operações de dinheiro e de reserva mandam `Idempotency-Key` (`newIdempotencyKey()`).
- **Erros:** a API devolve Problem Details.
  - Mostrar com `ErrorBox` ou `toast.fromError`.
  - Os erros de campo (`400`) aparecem junto do campo.
- **Permissões:** a tela esconde o que o perfil não pode fazer, mas **quem decide é a API**. Nenhuma regra de
  permissão ou de privacidade fica só no front.
- **Ligar uma tela à API real:** remover os handlers dessa tela em `src/mocks/handlers` quando já não houver
  nenhuma tela a usá-los.

## 4. Formulários

- **Ferramentas:** React Hook Form + Zod, com o esquema junto do formulário.
- **Validadores:** os de NIF, IBAN, matrícula, código postal e telefone estão em `shared/lib`; não duplicar.
- **Mensagens:** em português de Portugal.

## 5. Estilo

- **Tailwind:** com os tokens da marca de `src/styles.css`. Não usar cores soltas (`#hex`) nas telas.
- **Componentes:** usar os de `shared/ui/kit` (`Button`, `Card`, `Table`, `Field`…) antes de criar novos.
- **Estados das telas:** carregando (`Loading`), vazio (`Empty`) e erro (`ErrorBox`).
- **App do motorista e do instalador:** layout de telemóvel (`phone-frame`).

## 6. Formatação e verificação

- **Formatação:** Prettier (`npm run format`): sem ponto e vírgula, aspas simples e linhas até 160 caracteres.
- **Antes do PR:** `npm run typecheck`, `npm run lint` e `npm test` sem erros.
- **Testes:** testes de regras puras (`*.test.ts`) ficam junto do código, com Vitest.
