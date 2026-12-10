import { MailCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

/**
 * Fim de um registo por convite (T-00.04): a API não abre sessão, envia o e-mail para confirmar o e-mail e definir a
 * senha. Usado no convite da frota e na ativação de conta.
 */
export function ActivationEmailSent({ email, title, children }: { email: string; title: string; children?: ReactNode }) {
  return (
    <div role="status">
      <span className="grid size-12 place-items-center rounded-xl bg-ok-50 text-ok">
        <MailCheck className="size-6" />
      </span>
      <h1 className="mt-4 text-[24px] font-bold text-navy">{title}</h1>
      <p className="mt-2 text-sm text-graphite">
        Enviámos um e-mail para <strong className="text-navy">{email}</strong>. Abra o link para confirmar o e-mail e definir a senha. Depois, entre com esse
        e-mail e a senha nova.
      </p>
      {children}
      <p className="mt-4 text-[13px] text-muted">Não recebeu o e-mail? Veja a pasta de spam ou peça um novo convite a quem o enviou.</p>
      <Link to="/login" className="mt-5 inline-block text-sm font-semibold text-royal underline">
        Ir para a entrada
      </Link>
    </div>
  )
}
