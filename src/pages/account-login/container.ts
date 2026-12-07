import { useErrors } from '@/components/auth/accountForms'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { CurrentUser } from '@/shared/api/types'
import { homePath, useSessionFlag } from '@/shared/auth/session'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'

export const DEMO_PASSWORD = 'viamedia2026'

/** Estado e ações de DemoHint. */
export function useDemoHint() {
  const personas = useQuery({ queryKey: ['personas'], queryFn: endpoints.personas })
  return { personas }
}

/** Estado e ações de AccountLoginPage. */
export function useAccountLoginPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const expired = useSessionFlag((s) => s.expired)
  const setExpired = useSessionFlag((s) => s.setExpired)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState(false)
  const [codeStep, setCodeStep] = useState<{ ticket: string; sentTo: string; demoCode?: string } | null>(null)
  const [code, setCode] = useState('')
  const err = useErrors()
  const done = (me: CurrentUser) => {
    qc.clear()
    qc.setQueryData(qk.me, me)
    setExpired(false)
    navigate(homePath(me), { replace: true })
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    err.clear()
    setBusy(true)
    try {
      const r = await endpoints.passwordLogin(email, password)
      if (r.step === 'DONE') done(r.user)
      else {
        setCode('')
        setCodeStep(r)
      }
    } catch (x) {
      err.from(x)
    } finally {
      setBusy(false)
    }
  }
  const confirm = async (e: FormEvent) => {
    e.preventDefault()
    if (!codeStep) return
    err.clear()
    setBusy(true)
    try {
      done(await endpoints.verifyLoginCode(codeStep.ticket, code))
    } catch (x) {
      err.from(x)
    } finally {
      setBusy(false)
    }
  }
  return { expired, email, setEmail, password, setPassword, remember, setRemember, busy, codeStep, setCodeStep, code, setCode, err, submit, confirm }
}
