import { Logo } from '@/shared/ui/kit'
import { homePath } from '@/shared/auth/session'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { AUDIENCES, PROOFS, STEPS, useAccountButton, useHome } from './container'
import './style.css'

function AccountButton() {
  const { me } = useAccountButton()
  return me ? (
    <Link to={homePath(me)} className="rounded-xl bg-royal px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-600">
      A minha área
    </Link>
  ) : (
    <Link to="/login" className="rounded-xl bg-royal px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-600">
      Entrar
    </Link>
  )
}

export default function Home() {
  useHome()
  return (
    <div className="min-h-dvh bg-white text-navy">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Link to="/" aria-label="Via Media — início">
            <Logo className="h-8 w-auto" />
          </Link>
          <nav aria-label="Principal" className="flex items-center gap-5 text-sm font-medium">
            <a href="#como-funciona" className="hidden text-graphite hover:text-electric md:inline">
              Como funciona
            </a>
            <a href="#para-quem" className="hidden text-graphite hover:text-electric md:inline">
              Para quem
            </a>
            <Link to="/cadastro" className="hidden text-graphite hover:text-electric sm:inline">
              Criar conta
            </Link>
            <AccountButton />
          </nav>
        </div>
      </header>

      <main>
        <section className="bg-navy text-white">
          <div className="mx-auto max-w-6xl px-6 py-20 md:py-28">
            <p className="text-sm font-semibold tracking-wide text-turquoise uppercase">Publicidade em movimento</p>
            <h1 className="mt-3 max-w-3xl text-4xl leading-tight font-bold md:text-5xl">Publicidade em carros TVDE, com prova de que está na rua</h1>
            <p className="mt-5 max-w-2xl text-lg text-white/80">
              A Via Media liga agências e marcas a frotas e motoristas TVDE em Portugal. Do vinil aplicado ao pagamento final, cada passo fica registado na
              plataforma.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/cadastro" className="inline-flex items-center gap-2 rounded-xl bg-royal px-5 py-3 font-semibold text-white hover:bg-navy-600">
                Criar conta <ArrowRight className="size-4" aria-hidden />
              </Link>
              <a href="#como-funciona" className="rounded-xl border border-white/30 px-5 py-3 font-semibold text-white hover:bg-white/10">
                Ver como funciona
              </a>
            </div>
          </div>
        </section>

        <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-8 px-6 py-20">
          <h2 className="text-3xl font-bold">Como funciona</h2>
          <ol className="mt-10 grid gap-6 md:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-card border border-line bg-surface p-6">
                <span className="grid size-9 place-items-center rounded-full bg-electric text-sm font-bold text-white">{i + 1}</span>
                <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="para-quem" className="scroll-mt-8 bg-surface">
          <div className="mx-auto grid max-w-6xl gap-6 px-6 py-20 md:grid-cols-2">
            {AUDIENCES.map(({ icon: Icon, title, items }) => (
              <article key={title} className="rounded-card border border-line bg-white p-8">
                <Icon className="size-8 text-electric" aria-hidden />
                <h2 className="mt-4 text-2xl font-bold">{title}</h2>
                <ul className="mt-5 space-y-3 text-graphite">
                  {items.map((t) => (
                    <li key={t} className="flex gap-3">
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-electric" aria-hidden />
                      {t}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-20">
          <h2 className="text-3xl font-bold">Cada campanha com provas</h2>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {PROOFS.map(({ icon: Icon, title, text }) => (
              <div key={title}>
                <Icon className="size-6 text-electric" aria-hidden />
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-muted">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-navy text-white">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-6 py-16 md:flex-row md:items-center">
            <div>
              <h2 className="text-2xl font-bold">Pronto para começar?</h2>
              <p className="mt-2 text-white/80">Crie a conta da sua agência, marca ou frota. Motoristas independentes registam-se no app.</p>
            </div>
            <Link to="/cadastro" className="inline-flex items-center gap-2 rounded-xl bg-royal px-5 py-3 font-semibold text-white hover:bg-navy-600">
              Criar conta <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-muted">
          <p>© {new Date().getFullYear()} Via Media. Publicidade em movimento.</p>
          <nav aria-label="Rodapé" className="flex gap-5">
            <Link to="/login" className="hover:text-electric">
              Entrar
            </Link>
            <Link to="/cadastro" className="hover:text-electric">
              Criar conta
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
