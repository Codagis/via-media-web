import { Logo } from '@/shared/ui/kit'
import { Link } from 'react-router'
import './style.css'

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-surface px-6">
      <div className="max-w-md text-center">
        <Logo className="mx-auto mb-8 h-9 w-auto" />
        <h1 className="text-2xl font-bold text-navy">Página não encontrada</h1>
        <p className="mt-2 text-muted">O endereço não existe ou foi alterado.</p>
        <Link to="/" className="mt-6 inline-block font-semibold text-electric">
          Voltar ao início
        </Link>
      </div>
    </main>
  )
}
