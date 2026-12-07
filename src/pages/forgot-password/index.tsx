import { AuthShell } from '@/components/auth/AuthShell'
import { Header } from '@/components/auth/accountForms'
import { Button, Field, Input, Notice } from '@/shared/ui/kit'
import { KeyRound, Mail, MailCheck } from 'lucide-react'
import { useForgotPasswordPage } from './container'
import './style.css'

export default function ForgotPasswordPage() {
  const { navigate, email, setEmail, busy, sent, err, submit } = useForgotPasswordPage()
  if (sent)
    return (
      <AuthShell narrow>
        <Header
          title="Verifique o seu e-mail"
          subtitle="Se existir uma conta com este e-mail, enviámos um link para definir uma senha nova. O link é válido 1 hora."
          back={{ to: '/entrar', label: 'Voltar ao login' }}
        />
        <div className="mt-6 flex items-start gap-3 rounded-[12px] bg-electric-50 p-4 text-[13px] text-navy">
          <MailCheck className="mt-0.5 size-5 shrink-0 text-electric" />
          <span>
            Enviado para <strong>{email}</strong>. Não chegou? Veja a pasta de spam ou peça outra vez daqui a um minuto.
          </span>
        </div>
        {sent !== 'sent' && (
          <div className="mt-8 rounded-[12px] border border-dashed border-line bg-surface/60 p-4 text-[13px] text-graphite">
            <p className="font-semibold text-navy">Demonstração</p>
            {sent.demoLink ? (
              <>
                <p className="mt-1">Aqui não há e-mail: abra o link que seguiria na mensagem.</p>
                <Button size="sm" className="mt-3" icon={<KeyRound className="size-3.5" />} onClick={() => navigate(sent.demoLink!)}>
                  Abrir o link do e-mail
                </Button>
              </>
            ) : (
              <p className="mt-1">
                Este e-mail não tem conta, por isso não seguiria nenhum link. A mensagem no ecrã é a mesma, para não revelar que e-mails existem.
              </p>
            )}
          </div>
        )}
      </AuthShell>
    )
  return (
    <AuthShell narrow>
      <Header
        title="Esqueci a senha"
        subtitle="Indique o e-mail da conta. Enviamos um link para definir uma senha nova."
        back={{ to: '/entrar', label: 'Voltar ao login' }}
      />
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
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
        <Button type="submit" size="lg" className="w-full" icon={<Mail className="size-4" />} loading={busy}>
          Enviar link
        </Button>
      </form>
    </AuthShell>
  )
}
