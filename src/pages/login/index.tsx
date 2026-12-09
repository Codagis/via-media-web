import { AuthShell } from '@/components/auth/AuthShell'
import { API_MODE } from '@/shared/api/client'
import { ROLE } from '@/shared/lib/format'
import { Button, ErrorBox, Loading, Logo, Notice } from '@/shared/ui/kit'
import { ArrowRight, Car, LogIn, UserPlus } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import { ICON, useLoginPage } from './container'
import './style.css'

export default function LoginPage() {
  const { expired, personas, enter, reason, signIn, checking, home } = useLoginPage()
  if (home) return <Navigate to={home} replace />
  if (checking)
    return (
      <AuthShell narrow>
        <Loading label="A validar sessão…" />
      </AuthShell>
    )
  return (
    <AuthShell>
      <Logo variant="horizontal" className="mb-8 h-9 w-auto lg:hidden" />
      <h2 className="text-[26px] font-bold text-navy">Entrar</h2>
      {API_MODE === 'mock' ? (
        <>
          <p className="mt-1 text-sm text-muted">
            Demonstração com dados fictícios. Escolha o perfil com que quer entrar — pode trocar a qualquer momento no botão “Demo”.
          </p>
          {expired && (
            <Notice tone="amber" className="mt-4" title="Sessão terminada">
              A sessão foi revogada ou expirou. Entre novamente.
            </Notice>
          )}
          <div className="mt-6">
            {personas.isLoading && <Loading />}
            {personas.error && <ErrorBox error={personas.error} />}
            <div className="grid gap-2.5 sm:grid-cols-2">
              {personas.data?.map((p) => {
                const Icon = ICON[p.role] ?? Car
                return (
                  <button
                    key={p.userId}
                    onClick={() => enter(p.userId)}
                    className="group flex items-start gap-3 rounded-[14px] border border-line bg-white p-4 text-left transition-all hover:-translate-y-px hover:border-electric/50 hover:shadow-md"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-electric-50 text-electric group-hover:bg-electric group-hover:text-white">
                      <Icon className="size-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[11px] font-bold tracking-wide text-electric uppercase">{ROLE[p.role]}</span>
                      <span className="block text-[15px] font-semibold text-navy">{p.name}</span>
                      <span className="block truncate text-[12px] text-muted">{p.orgName}</span>
                      <span className="mt-1.5 block text-[12px] leading-snug text-graphite/80">{p.description}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              <p className="text-sm text-muted">Quer ver o login com e-mail e senha, ou como uma conta é criada?</p>
              <span className="flex flex-wrap gap-2">
                <Link to="/entrar">
                  <Button variant="secondary" icon={<LogIn className="size-4" />}>
                    Ver a tela de login
                  </Button>
                </Link>
                <Link to="/cadastro">
                  <Button variant="secondary" icon={<UserPlus className="size-4" />}>
                    Simular um cadastro
                  </Button>
                </Link>
              </span>
            </div>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">Use a sua conta Via Media. A equipa da Via Media e quem ativou o segundo fator confirmam com um código.</p>
          {reason && (
            <Notice tone={reason.tone} className="mt-4" title={reason.title}>
              {reason.text}
            </Notice>
          )}
          <Button size="lg" className="mt-6" icon={<ArrowRight className="size-4" />} onClick={signIn}>
            Entrar com conta Via Media
          </Button>
          <p className="mt-4 text-[13px] text-muted">
            Ainda não tem conta?{' '}
            <Link to="/cadastro" className="font-semibold text-electric">
              Criar conta
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  )
}
