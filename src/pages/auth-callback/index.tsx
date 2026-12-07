import { AuthShell } from '@/components/auth/AuthShell'
import { Button, Loading, Notice } from '@/shared/ui/kit'
import { Link } from 'react-router'
import { useAuthCallbackPage } from './container'
import './style.css'

export default function AuthCallbackPage() {
  const { failure } = useAuthCallbackPage()
  return (
    <AuthShell narrow>
      {failure ? (
        <>
          <Notice tone="red" title="Não foi possível entrar">
            {failure}
          </Notice>
          <Link to="/login" className="mt-6 inline-block">
            <Button>Voltar ao login</Button>
          </Link>
        </>
      ) : (
        <Loading label="A entrar…" />
      )}
    </AuthShell>
  )
}
