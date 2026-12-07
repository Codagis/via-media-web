# Modelo de Pull Request — Via Media Front-end

> Copie o conteúdo a partir de **"Título do PR"** para a descrição do pull request e preencha todas as
> seções. Seções que não se aplicam devem ficar com **"Não se aplica"** e o motivo, nunca apagadas.
> As regras completas estão em [`NORMAS_FRONT.md`](../NORMAS_FRONT.md) e em
> [`PADRAO_DE_PAGINAS.md`](PADRAO_DE_PAGINAS.md).

---

## Padrões obrigatórios

### Nome da branch

```
<TIPO>_<RESUMO_DA_IMPLEMENTACAO_EM_4_PALAVRAS>
```

- `TIPO` em maiúsculas, conforme o **Conventional Commits**.
- Resumo com **exatamente 4 palavras**, em **MAIÚSCULAS**, **sem acentos**, separadas por **underline**.

| Tipo       | Uso                                       | Exemplo                                         |
| ---------- | ----------------------------------------- | ----------------------------------------------- |
| `FEAT`     | Funcionalidade nova                       | `FEAT_CRIANDO_TELA_LOGIN_USUARIO`               |
| `FIX`      | Correção de bug                           | `FIX_CORRIGINDO_FILTRO_LISTA_CAMPANHAS`         |
| `REFACTOR` | Reestruturação sem mudar comportamento    | `REFACTOR_SEPARANDO_CONTAINER_TELA_FROTA`       |
| `PERF`     | Desempenho                                | `PERF_REDUZINDO_TAMANHO_BUNDLE_INICIAL`         |
| `TEST`     | Somente testes                            | `TEST_COBRINDO_VALIDADORES_FORMULARIO_CADASTRO` |
| `DOCS`     | Somente documentação                      | `DOCS_ATUALIZANDO_NORMAS_FRONT_PROJETO`         |
| `STYLE`    | Formatação (Prettier), sem mudar o visual | `STYLE_PADRONIZANDO_FORMATACAO_PAGINAS_ADMIN`   |
| `BUILD`    | Build, dependências, Vite, Capacitor      | `BUILD_ATUALIZANDO_VERSAO_REACT_ROUTER`         |
| `CI`       | Pipeline                                  | `CI_ADICIONANDO_ETAPA_LIGHTHOUSE_PIPELINE`      |
| `CHORE`    | Manutenção geral                          | `CHORE_REMOVENDO_MOCKS_TELA_LOGIN`              |
| `REVERT`   | Reversão                                  | `REVERT_DESFAZENDO_ALTERACAO_FLUXO_LOGIN`       |

### Título do PR e commits

Formato **Conventional Commits** — `<tipo>(<escopo>): <descrição no imperativo>`:

```
feat(agency): adiciona filtro por estado na lista de campanhas
```

O escopo é a área ou a parte afetada: `public`, `auth`, `agency`, `brand`, `fleet`, `driver`, `installer`,
`admin`, `common`, `shared`, `seo`, `build`.

---

<!-- ======================= COPIE A PARTIR DAQUI ======================= -->

## Título do PR

`<tipo>(<escopo>): <descrição>`

## Branch

| Campo              | Valor                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| Branch de origem   | `<TIPO>_<PALAVRA>_<PALAVRA>_<PALAVRA>_<PALAVRA>`                                                       |
| Branch de destino  | `main` / `develop`                                                                                     |
| Tipo da mudança    | `FEAT` / `FIX` / `REFACTOR` / `PERF` / `TEST` / `DOCS` / `STYLE` / `BUILD` / `CI` / `CHORE` / `REVERT` |
| Área(s) afetada(s) | ex.: `agency`, `common`                                                                                |
| Tela / história    | ex.: `T-02.03 — Lista de campanhas` (ver `via-media-ms/Docs/HISTORIAS_POR_TELA.md`)                    |
| Tarefa / issue     | link do cartão no Trello                                                                               |
| PR da API ligado   | link do PR do `via-media-ms`, quando a tela depende de endpoints novos                                 |

## Objetivo

_O que deve ser entregue e por quê. Descreva o problema de negócio ou técnico que este PR resolve, em 2 a
5 linhas._

## O que foi alterado na branch

_Liste as mudanças de forma objetiva, agrupadas por camada. Remova as linhas que não se aplicam._

| Camada                                                                                                          | Arquivo / componente | Alteração |
| --------------------------------------------------------------------------------------------------------------- | -------------------- | --------- |
| Página — HTML (`pages/<...>/index.tsx`)                                                                         |                      |           |
| Página — estados e funções (`pages/<...>/container.ts`)                                                         |                      |           |
| Página — estilo (`pages/<...>/style.css`)                                                                       |                      |           |
| Layout da área (`layouts/<área>/`)                                                                              |                      |           |
| Componentes reutilizados (`components/`)                                                                        |                      |           |
| Rotas (`routes.ts`, `routes/`, `<Routes>` do layout)                                                            |                      |           |
| API (`shared/api/endpoints.ts`, `types.ts`, `qk`)                                                               |                      |           |
| Formulários (esquema Zod, validadores `shared/lib`)                                                             |                      |           |
| Kit de UI e base (`shared/ui`, `shared/lib`)                                                                    |                      |           |
| Mocks (`mocks/handlers`, `mocks/domain`)                                                                        |                      |           |
| SEO (`shared/seo`, `PUBLIC_PAGES`, `PRIVATE_PREFIXES`)                                                          |                      |           |
| Configuração (`.env.*`, `vite.config.ts`, `react-router.config.ts`, `capacitor.config.ts`, `deploy/nginx.conf`) |                      |           |
| Imagens e ficheiros públicos (`public/`)                                                                        |                      |           |
| Testes                                                                                                          |                      |           |
| Documentação                                                                                                    |                      |           |

## Telas e rotas novas ou alteradas

_Não se aplica / preencha:_

| Rota                | Pasta da página          | Perfis com acesso   | Pública (indexada)? | Estados tratados                 |
| ------------------- | ------------------------ | ------------------- | ------------------- | -------------------------------- |
| `/agency/campaigns` | `pages/agency/campaigns` | ex.: `AGENCY_ADMIN` | Não                 | carregando, vazio, erro, sucesso |

## API consumida

_Não se aplica / preencha:_

| Método | Rota da API   | Função em `endpoints` | Chave de cache (`qk`) | Invalida após escrita | `Idempotency-Key` |
| ------ | ------------- | --------------------- | --------------------- | --------------------- | ----------------- |
| `GET`  | `/api/v1/...` |                       |                       |                       | Não               |

- [ ] Ligada à API real (os handlers desta tela foram removidos de `src/mocks` quando nenhuma outra tela os usa).
- [ ] Ainda só com mocks (motivo: \_\_\_).

## SEO e páginas públicas

- [ ] Não altera páginas públicas.
- [ ] A página exporta `meta` com `seo({ title, description, path })` (title até ~60 caracteres, description
      entre 70 e 160).
- [ ] Um `h1` por página e títulos em hierarquia.
- [ ] Página registada em `PUBLIC_PAGES` (pré-renderizada e no sitemap).
- [ ] O HTML gerado pelo `npm run build` mostra o texto e as meta tags sem JavaScript.
- [ ] Imagens com `alt`, `width` e `height`, em AVIF/WebP, e `loading="lazy"` abaixo da dobra.
- [ ] Lighthouse em telemóvel: SEO ≥ 95 e Performance ≥ 90.
- [ ] Prefixo privado novo incluído em `PRIVATE_PREFIXES`, `scripts/preview.mjs` e `deploy/nginx.conf`.

_Resultados do Lighthouse (Performance / Acessibilidade / Boas práticas / SEO):_

## Segurança

- [ ] Sem impacto de segurança.
- [ ] Nenhum segredo, token, senha ou dado pessoal no código, em `.env.*` versionados, em `console.log`, na URL
      ou neste PR.
- [ ] Tokens só em memória (`src/shared/auth/oidc.ts`): nada de tokens em `localStorage` / `sessionStorage`.
- [ ] Identificadores do próprio utilizador/organização vêm da sessão (`useMe`), não de parâmetros da URL.
- [ ] Rotas privadas dentro de `routes/app/` (com `AreaGate` e `noindex`).
- [ ] O que a tela esconde por perfil também é negado pela API (nenhuma regra de permissão só no front).
- [ ] Sem `dangerouslySetInnerHTML` com conteúdo vindo do utilizador ou da API.

_Descreva riscos e decisões de segurança:_

## Como testar

1. _Pré-requisitos (ex.: modo mock com `npm run dev`, ou API local com `npm run dev:http` e `docker compose up -d`
   no `via-media-ms`)._
2. _Perfil com que entrar e passos para reproduzir / validar._
3. _Resultado esperado._

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

## Evidências

_Prints da tela em telemóvel (375 px) e em desktop, nos estados carregando, vazio, erro e sucesso; saída dos
comandos acima; Lighthouse quando houver página pública. Sem dados reais nem tokens._

| Telemóvel | Desktop |
| --------- | ------- |
|           |         |

## Checklist de normas

- [ ] Branch no padrão `<TIPO>_<4_PALAVRAS>` e título/commits no padrão Conventional Commits.
- [ ] Cada página na sua pasta em `src/pages/` com `index.tsx`, `container.ts` e `style.css`.
- [ ] `index.tsx` só com JSX; estados, queries, mutations e funções no hook `use<Página>()` do `container.ts`
      (sem JSX).
- [ ] Estilo em Tailwind com os tokens da marca (sem `#hex` soltos); `style.css` só para o que o Tailwind não
      resolve, com classes prefixadas pelo nome da página.
- [ ] Uma página não importa de outra; o que é partilhado está em `src/components/` ou `src/shared/`.
- [ ] Imports entre pastas pelo alias `@/`; relativos só dentro da pasta da página.
- [ ] Pedidos só por `shared/api` (sem `fetch` direto), com TanStack Query e chaves em `qk`; escrita com
      `useMutation` e invalidação das chaves.
- [ ] Operações de dinheiro e de reserva enviam `Idempotency-Key`.
- [ ] Erros da API mostrados com `ErrorBox` / `toast.fromError`, e erros de campo junto do campo.
- [ ] Formulários com React Hook Form + Zod, usando os validadores de `shared/lib`.
- [ ] Componentes do `shared/ui/kit` usados antes de criar novos.
- [ ] Textos e mensagens em português de Portugal.
- [ ] Contraste de pelo menos 4.5:1 e elementos interativos acessíveis (rótulos, `alt`, foco).
- [ ] Telas do motorista e do instalador testadas no layout de telemóvel.
- [ ] `npm run typecheck`, `npm run lint`, `npm test` e `npm run build` passando localmente; código formatado
      com `npm run format`.
- [ ] README / `Docs` / `NORMAS_FRONT.md` atualizados quando o comportamento ou o padrão mudou.

## Pontos de atenção para o revisor

_Decisões que merecem discussão, alternativas descartadas, dívidas técnicas criadas, próximos passos._

## Breaking changes

- [ ] Não há.
- [ ] Há — descreva o que quebra (rotas, URLs públicas, variáveis de ambiente, contrato com a API), quem é
      afetado e como migrar. URLs públicas alteradas precisam de redirecionamento 301 em `deploy/nginx.conf`.

<!-- ======================== ATÉ AQUI ======================== -->
