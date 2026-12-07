import { useErrors } from '@/components/auth/accountForms'
import { endpoints } from '@/shared/api/endpoints'
import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router'

export const RULES: [string, (p: string) => boolean][] = [
  ['Pelo menos 10 caracteres', (p) => p.length >= 10],
  ['Letras e números', (p) => /[A-Za-z]/.test(p) && /\d/.test(p)],
]

/** Estado e ações de NewPasswordPage. */
export function useNewPasswordPage() {
  const { token = '' } = useParams()
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const err = useErrors()
  const ok = RULES.every(([, test]) => test(password)) && password === again
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    err.clear()
    setBusy(true)
    try {
      setDone((await endpoints.confirmPasswordReset(token, password)).email)
    } catch (x) {
      err.from(x)
    } finally {
      setBusy(false)
    }
  }
  return { password, setPassword, again, setAgain, busy, done, err, ok, submit }
}
