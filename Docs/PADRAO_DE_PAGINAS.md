# Padrão de páginas — Via Media Front-end

Cada página tem a sua pasta dentro de `src/pages/`. Na pasta ficam sempre os mesmos três ficheiros:

| Ficheiro       | O que contém                                                             | O que **não** contém               |
| -------------- | ------------------------------------------------------------------------ | ---------------------------------- |
| `index.tsx`    | Todo o HTML (JSX) da página e os seus subcomponentes visuais             | `useState`, `useQuery`, handlers…  |
| `container.ts` | Estados, queries, mutations, funções, constantes e tipos da página       | JSX (por isso é `.ts`, não `.tsx`) |
| `style.css`    | CSS específico da página (animações, seletores que o Tailwind não cobre) | Estilo comum: esse vai em Tailwind |

```
src/pages/login/
├── index.tsx       ← o que se vê
├── container.ts    ← o que a página faz
└── style.css       ← estilo próprio da página
```

## 1. Onde fica cada página

- **Uma pasta por página**, com nome em inglês, minúsculas e hífens: `pages/login`, `pages/forgot-password`.
- **Páginas de uma área** ficam numa subpasta da área: `pages/agency/campaigns`, `pages/admin/users`. As páginas
  públicas (site, sem login) ficam em `pages/public/` (ex.: `pages/public/home`).
- **Páginas usadas por várias áreas** ficam em `pages/common/` (ex.: `pages/common/campaign-dashboard`).
- **O layout de cada área** (menu, cabeçalho e as sub-rotas `<Routes>`) segue o mesmo padrão em `src/layouts/<área>/`.

```
src/
├── pages/                 uma pasta por página
│   ├── login/  signup/  invite/  activate/  account-login/  forgot-password/  new-password/  blocked-account/
│   ├── public/<página>/   páginas públicas: home, not-found (a rota em src/routes/ define o meta de SEO)
│   ├── agency/<página>/   brand/<página>/   fleet/<página>/   driver/<página>/   installer/<página>/   admin/<página>/
│   └── common/<página>/   páginas partilhadas entre áreas
├── layouts/<área>/        menu e sub-rotas de cada área (index.tsx, container.ts, style.css)
├── components/            peças reutilizadas por mais de uma página
│   ├── layout/            DesktopShell, AreaGate…
│   ├── auth/  account/    partes das telas de acesso
│   ├── common/            componentes usados por várias áreas
│   └── <área>/            componentes usados por várias páginas da mesma área
├── routes/                ficheiros de rota do React Router (finos: só meta e o re-export da página)
└── shared/                API, sessão, UI base (kit), lib, mapa, SEO
```

## 2. `index.tsx` — o HTML

- Exporta a página com `export default`.
- Começa por chamar o hook do container e só usa o que ele devolve:

```tsx
import { useLoginPage } from './container'
import './style.css'

export default function LoginPage() {
  const { expired, personas, enter } = useLoginPage()
  return (
    <AuthShell>
      <h2 className="text-[26px] font-bold text-navy">Entrar</h2>
      {expired && (
        <Notice tone="amber" title="Sessão terminada">
          …
        </Notice>
      )}
      {personas.data?.map((p) => (
        <button key={p.userId} onClick={() => enter(p.userId)}>
          …
        </button>
      ))}
    </AuthShell>
  )
}
```

- Subcomponentes visuais usados só nesta página (um modal, uma linha de tabela) ficam no mesmo `index.tsx`.
  Se tiverem estado próprio, têm o seu hook no container (`useInviteModal`, `useRow`…).
- Pode ter lógica de apresentação simples: condições (`a && <X/>`), `map`, classes condicionais e variáveis que
  montam JSX (`const nav = [{ icon: <Megaphone /> … }]`).
- **Não** tem `useState`, `useQuery`, `useMutation`, chamadas à API nem regras de negócio.

## 3. `container.ts` — estados e funções

- Um hook por componente com estado, com o nome `use<Componente>`: `LoginPage` → `useLoginPage`.
- O hook recebe só as props de que precisa e devolve um objeto com o que o `index.tsx` usa.
- Ficam aqui também as constantes, os tipos e as funções puras da página (ex.: `STEPS`, `ICON`, `type Filter`).
- Sem JSX: se algo precisa de JSX, fica no `index.tsx`.

```ts
export function useLoginPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const expired = useSessionFlag((s) => s.expired)
  const personas = useQuery({ queryKey: ['personas'], queryFn: endpoints.personas })
  const enter = async (userId: string) => {
    const me = await endpoints.mockLogin(userId)
    qc.setQueryData(qk.me, me)
    navigate(homePath(me), { replace: true })
  }
  return { expired, personas, enter }
}
```

> Hooks que dependem do resultado de um `if (...) return` (ex.: só depois de os dados carregarem) ficam num
> subcomponente com o seu próprio hook, para respeitar as regras dos hooks do React.

## 4. `style.css` — o estilo

- O estilo do dia a dia é **Tailwind**, direto nas classes do `index.tsx`, com as cores e medidas do tema
  (`text-navy`, `bg-royal`, `rounded-[14px]`…). Não copiar classes Tailwind para o CSS.
- O `style.css` é só para o que o Tailwind não resolve bem: animações (`@keyframes`), seletores de elementos de
  bibliotecas (ex.: `.maplibregl-popup`), `@media print` de uma página.
- Prefixar as classes com o nome da página para não colidir com outras: `.login-hero`, `.report-print`.
- O ficheiro existe sempre (mesmo vazio, só com o comentário de cabeçalho) e é importado no `index.tsx` com
  `import './style.css'`.

## 5. Rotas

As rotas continuam registadas em `src/routes.ts`. Os ficheiros de `src/routes/` são finos:

```tsx
// src/routes/app/login.tsx — rota privada: só aponta para a página
export { default } from '@/pages/login'
```

```tsx
// src/routes/home.tsx — rota pública: meta de SEO + página
export const meta: Route.MetaFunction = () => seo({ title: '…', description: '…', path: '/' })
export { default } from '@/pages/public/home'
```

As sub-rotas de cada área ficam no `<Routes>` do layout (`src/layouts/<área>/index.tsx`).

## 5.1 Componentes e utilitários partilhados

Antes de criar um componente, veja se já existe:

| Para quê                                                     | Onde                                                                                                                                                                          |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estrutura da área: menu lateral (web) e barra inferior (app) | `DesktopShell` e `MobileShell` em `components/layout/chrome.tsx`; o menu de cada área está em `layouts/<área>`, filtrado por papel e pelas funções do plano (`usePlan().has`) |
| Tabela, filtros e paginação                                  | `Table`/`Th`/`Td` (`shared/ui/kit`); `ListToolbar`, `SearchBox`, `FilterSelect`, `usePage`, `paginate` e `Pagination` (`components/common/listTools`)                         |
| Formulário e campos validados                                | `Field`, `Input`, `Select`, `Textarea`; `NifField`, `IbanField`, `PlateField`, `PostalCodeField`, `PhoneField` e `DistrictMunicipalityFields` (`shared/ui/inputs`)            |
| Envio e pré-visualização de ficheiros                        | `FileField`, `DocumentSides`; `FilePreview` (PDF e imagem) e `PhotoGrid`                                                                                                      |
| Mensagens, confirmação e estados                             | `toast` e `useAction`; `confirmAction` (nunca o `confirm()` do browser); `Notice`, `Empty`, `Loading`, `ErrorBox`                                                             |
| Formatos                                                     | `money`, `date`, `dateTime`, `time` (`shared/lib/format`): euro e fuso `Europe/Lisbon` na tela; a API guarda em UTC                                                           |
| Validadores                                                  | `isValidNif`, `isValidIban`, `isPlate`, `isPostalCode`, `phoneProblem` (`shared/lib/fields`)                                                                                  |

## 6. Criar uma página nova

1. Criar a pasta `src/pages/<área>/<página>/` com `index.tsx`, `container.ts` e `style.css`.
2. Escrever o hook `use<Página>()` no container e o JSX no index.
3. Registar a rota: no `<Routes>` do layout da área ou, se for uma página de topo, em `src/routes.ts` com um
   ficheiro em `src/routes/` (pública: com `meta` via `seo()` e entrada em `PUBLIC_PAGES`).
4. Se um componente passar a ser usado por outra página, movê-lo para `src/components/`.

## 7. Imports

- Sempre pelo alias `@/` entre pastas (`@/components/common/listTools`, `@/shared/ui/kit`).
- Relativo (`./container`, `./style.css`) só dentro da própria pasta da página.
- Uma página não importa de outra página. Se precisar do mesmo componente, ele vai para `src/components/`.
  Exceções: os layouts importam as páginas para as sub-rotas, e o `AreaGate` mostra `pages/blocked-account`.
