import { useErrors } from '@/components/auth/accountForms'
import { endpoints } from '@/shared/api/endpoints'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'

/** Estado e ações de ForgotPasswordPage. */
export function useForgotPasswordPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState<{ demoLink: string | null } | 'sent' | null>(null)
  const err = useErrors()
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    err.clear()
    setBusy(true)
    try {
      setSent((await endpoints.requestPasswordReset(email)) ?? 'sent')
    } catch (x) {
      err.from(x)
    } finally {
      setBusy(false)
    }
  }
  return { navigate, email, setEmail, busy, sent, err, submit }
}
