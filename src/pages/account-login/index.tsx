import { AuthShell } from '@/components/auth/AuthShell'
import { Header, PasswordInput } from '@/components/auth/accountForms'
import { API_MODE } from '@/shared/api/client'
import { ROLE } from '@/shared/lib/format'
import { Button, Checkbox, Field, Input, Notice } from '@/shared/ui/kit'
import { LogIn, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'
import { DEMO_PASSWORD, useAccountLoginPage, useDemoHint } from './container'
import './style.css'

function DemoHint({ onPick }: { onPick: (email: string) => void }) {
  const { personas } = useDemoHint()
  return (
    <div className="mt-8 rounded-[12px] border border-dashed border-line bg-surface/60 p-4 text-[13px] text-graphite">
      <p className="font-semibold text-navy">Demonstração</p>
      <p className="mt-1">
        Use o e-mail de qualquer perfil e a senha <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[12px] text-navy">{DEMO_PASSWORD}</code>. A
        agência e a Via Media pedem também um código, que aqui aparece no ecrã.
      </p>
      {personas.data && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {personas.data.slice(0, 7).map((p) => (
            <button
              key={p.userId}
              type="button"
              onClick={() => onPick(p.email)}
              className="rounded-full border border-line bg-white px-2.5 py-1 text-[12px] font-semibold text-navy hover:border-electric/50 hover:text-electric"
              title={p.email}
            >
              {p.name.split(' ')[0]} · {ROLE[p.role]}
            </button>
          ))}
        </div>
      )}
      <Link to="/login" className="mt-3 inline-block text-[12px] font-semibold text-electric">
        Voltar aos perfis de demonstração
      </Link>
    </div>
  )
}

export default function AccountLoginPage() {
  const { expired, email, setEmail, password, setPassword, remember, setRemember, busy, codeStep, setCodeStep, code, setCode, err, submit, confirm } =
    useAccountLoginPage()
  if (codeStep)
    return (
      <AuthShell narrow>
        <Header
          title="Confirme que é você"
          subtitle={
            <>
              Enviámos um código de 6 dígitos para <strong className="text-navy">{codeStep.sentTo}</strong>. É válido 10 minutos.
            </>
          }
          back={{
            label: 'Voltar',
            onClick: () => {
              err.clear()
              setCodeStep(null)
            },
          }}
        />
        <form onSubmit={confirm} className="mt-6 space-y-4" noValidate>
          {err.message && (
            <Notice tone="red" title={err.message.title}>
              {err.message.detail}
            </Notice>
          )}
          <Field label="Código" error={err.fields.code}>
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                err.clearField('code')
              }}
              className="tabular text-center text-xl tracking-[0.5em]"
              placeholder="••••••"
            />
          </Field>
          <Button type="submit" size="lg" className="w-full" icon={<ShieldCheck className="size-4" />} loading={busy} disabled={code.length !== 6}>
            Confirmar e entrar
          </Button>
        </form>
        {codeStep.demoCode && (
          <div className="mt-8 rounded-[12px] border border-dashed border-line bg-surface/60 p-4 text-[13px] text-graphite">
            <p className="font-semibold text-navy">Demonstração</p>
            <p className="mt-1">
              O código que seguiria por e-mail é{' '}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[13px] font-semibold text-navy">{codeStep.demoCode}</code>.{' '}
              <button type="button" className="font-semibold text-electric" onClick={() => setCode(codeStep.demoCode ?? '')}>
                Preencher
              </button>
            </p>
          </div>
        )}
      </AuthShell>
    )

  return (
    <AuthShell narrow>
      <Header title="Entrar" subtitle="Use o e-mail e a senha da sua conta Via Media." />
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        {expired && (
          <Notice tone="amber" title="Sessão terminada">
            A sessão foi revogada ou expirou. Entre novamente.
          </Notice>
        )}
        {err.message && (
          <Notice tone="red" title={err.message.title}>
            {err.message.detail}
          </Notice>
        )}
        <Field label="E-mail" error={err.fields.email}>
          <Input
            type="email"
            autoComplete="username"
            autoFocus
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              err.clearField('email')
            }}
            placeholder="nome@empresa.pt"
          />
        </Field>
        <Field label="Senha" error={err.fields.password}>
          <PasswordInput
            value={password}
            autoComplete="current-password"
            onChange={(v) => {
              setPassword(v)
              err.clearField('password')
            }}
          />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <Checkbox checked={remember} onChange={setRemember} label="Manter sessão iniciada" />
          <Link to="/entrar/esqueci" state={{ email }} className="text-[13px] font-semibold whitespace-nowrap text-electric">
            Esqueci a senha
          </Link>
        </div>
        <Button type="submit" size="lg" className="w-full" icon={<LogIn className="size-4" />} loading={busy}>
          Entrar
        </Button>
      </form>
      <p className="mt-6 text-center text-[13px] text-muted">
        Ainda não tem conta?{' '}
        <Link to="/cadastro" className="font-semibold text-electric">
          Criar conta
        </Link>
      </p>
      {API_MODE === 'mock' && (
        <DemoHint
          onPick={(e) => {
            setEmail(e)
            setPassword(DEMO_PASSWORD)
            err.clear()
          }}
        />
      )}
    </AuthShell>
  )
}
