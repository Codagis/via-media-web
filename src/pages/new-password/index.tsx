import { AuthShell } from '@/components/auth/AuthShell'
import { Header, PasswordInput } from '@/components/auth/accountForms'
import { Button, Field, Notice } from '@/shared/ui/kit'
import { KeyRound, LogIn } from 'lucide-react'
import { Link } from 'react-router'
import { RULES, useNewPasswordPage } from './container'
import './style.css'

export default function NewPasswordPage() {
  const { password, setPassword, again, setAgain, busy, done, err, ok, submit } = useNewPasswordPage()
  if (done)
    return (
      <AuthShell narrow>
        <Header title="Senha alterada" subtitle={`Já pode entrar com ${done} e a senha nova.`} />
        <Link to="/entrar">
          <Button size="lg" className="mt-6 w-full" icon={<LogIn className="size-4" />}>
            Ir para o login
          </Button>
        </Link>
      </AuthShell>
    )
  return (
    <AuthShell narrow>
      <Header title="Definir senha nova" subtitle="Escolha uma senha que não use noutros sítios." back={{ to: '/entrar', label: 'Voltar ao login' }} />
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        {err.message && (
          <Notice tone="red" title={err.message.title}>
            {err.message.detail}
          </Notice>
        )}
        <Field label="Senha nova" error={err.fields.password}>
          <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
        </Field>
        <ul className="space-y-1 text-[12px]">
          {RULES.map(([label, test]) => (
            <li key={label} className={test(password) ? 'text-ok' : 'text-muted'}>
              {test(password) ? '✓' : '•'} {label}
            </li>
          ))}
        </ul>
        <Field label="Repita a senha" error={again && again !== password ? 'As senhas não são iguais.' : undefined}>
          <PasswordInput value={again} onChange={setAgain} autoComplete="new-password" />
        </Field>
        <Button type="submit" size="lg" className="w-full" icon={<KeyRound className="size-4" />} loading={busy} disabled={!ok}>
          Guardar senha
        </Button>
      </form>
    </AuthShell>
  )
}
