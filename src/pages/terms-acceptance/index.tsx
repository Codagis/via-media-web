import { DemoPanel } from '@/components/layout/chrome'
import { Button, Card, Checkbox, Logo } from '@/shared/ui/kit'
import { FileText, LogOut } from 'lucide-react'
import { useTermsAcceptancePage } from './container'
import './style.css'

/** Saiu uma nova versão dos termos de uso ou da política de privacidade: pede o aceite antes de abrir a área (T-00.05). */
export default function TermsAcceptancePage() {
  const { me, accepted, toggle, error, submit, sending, logout } = useTermsAcceptancePage()
  return (
    <div className="min-h-screen bg-surface">
      <header className="flex h-14 items-center justify-between border-b border-line bg-white px-4 md:px-8">
        <Logo variant="horizontal" className="h-6 w-auto" />
        <Button size="sm" variant="ghost" icon={<LogOut className="size-4" />} onClick={() => void logout()}>
          Terminar sessão
        </Button>
      </header>
      <main className="mx-auto w-full max-w-[640px] px-4 py-8">
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-electric-50 text-electric">
              <FileText className="size-5" />
            </span>
            <div>
              <h1 className="text-xl font-bold text-navy">Atualizámos os termos</h1>
              <p className="mt-1 text-[14px] text-graphite">
                {me?.name ? `${me.name.split(' ')[0]}, há` : 'Há'} uma nova versão dos termos de uso e da política de privacidade da Via Media. Para continuar a
                usar a plataforma, leia e aceite a versão em vigor.
              </p>
            </div>
          </div>
          <div className="mt-5">
            <Checkbox
              checked={accepted}
              onChange={toggle}
              label="Li e aceito os termos de uso e a política de privacidade da Via Media"
              description="Guardamos a versão que aceitou, com a data e a hora."
            />
            {error && (
              <p role="alert" className="mt-2 text-[12px] font-medium text-bad">
                {error}
              </p>
            )}
          </div>
          <Button className="mt-5" loading={sending} onClick={submit}>
            Aceitar e continuar
          </Button>
        </Card>
      </main>
      <DemoPanel />
    </div>
  )
}
