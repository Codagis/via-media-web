import { useLogout } from '@/components/layout/chrome'
import { API_MODE, ApiError } from '@/shared/api/client'
import { endpoints, qk } from '@/shared/api/endpoints'
import type { ContactInput, CurrentUser, NotificationTopic } from '@/shared/api/types'
import type { Tone } from '@/shared/lib/format'
import { login } from '@/shared/auth/oidc'
import { useMe } from '@/shared/auth/session'
import { contactProblems, preferencesWith } from '@/shared/lib/profile'
import { confirmAction, toast, useAction } from '@/shared/ui/feedback'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import type { MfaState } from '@/shared/lib/profile'

export { accessLevels, canCloseAccount, canSwitchOffMfa, isMfaMandatory, mfaState, NAME_MAX, phoneLabel } from '@/shared/lib/profile'

export const MFA_STATE: Record<MfaState, [string, Tone]> = {
  ON: ['Ligado', 'green'],
  SETUP: ['Falta configurar', 'amber'],
  OFF: ['Desligado', 'neutral'],
}

/** Estado de ProfilePage: a pessoa da sessão. */
export function useProfilePage() {
  const me = useMe()
  return { me }
}

/** Estado e ações de ContactCard: ver e editar o nome e o telefone; o e-mail muda no Keycloak. */
export function useContactCard(me: CurrentUser) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<ContactInput>({ name: me.name, phone: me.phone ?? '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction(() => endpoints.changeContact({ name: form.name.trim(), phone: form.phone }), {
    success: 'Contacto guardado',
    onSuccess: (user) => {
      qc.setQueryData(qk.me, user)
      setErrors({})
      setEditing(false)
    },
  })
  const put = (key: keyof ContactInput) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== key)))
  }
  const edit = () => {
    setForm({ name: me.name, phone: me.phone ?? '' })
    setErrors({})
    setEditing(true)
  }
  const submit = () => {
    const problems = contactProblems(form)
    setErrors(problems)
    if (Object.keys(problems).length) return
    save.mutate(undefined, { onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}) })
  }
  const changeEmail = () => {
    if (API_MODE === 'http') return void login({ action: 'UPDATE_EMAIL' })
    toast.info('Mudar o e-mail', 'Na API real, abre o login da Via Media para indicar o novo e-mail, que só muda depois da confirmação no novo endereço.')
  }
  return { editing, setEditing, form, errors, put, edit, submit, save, changeEmail }
}

/** Estado e ações de SecurityCard: o segundo fator e terminar as sessões. */
export function useSecurityCard() {
  const qc = useQueryClient()
  const logout = useLogout()
  const mfa = useQuery({ queryKey: qk.mfa, queryFn: endpoints.mfaStatus })
  const change = useAction((enabled: boolean) => endpoints.changeMfa(enabled), {
    success: (s) => (s.enabled ? 'Segundo fator ligado' : 'Segundo fator desligado'),
    onSuccess: (status, enabled) => {
      qc.setQueryData(qk.mfa, status)
      if (API_MODE !== 'http') return
      // Desligar termina as sessões no Keycloak. Ligar pede um login novo com o código (ou para o configurar).
      if (!enabled) return void logout('sessoes-terminadas')
      if (!status.verifiedInCurrentSession) void login({ prompt: 'login' })
    },
  })
  const revoke = useAction(() => endpoints.revokeSessions(), { onSuccess: () => void logout('sessoes-terminadas') })
  const switchOn = async () => {
    const ok = await confirmAction({
      title: 'Ligar o segundo fator?',
      body: 'Vai entrar de novo e configurar a aplicação autenticadora (por exemplo, Google Authenticator). Depois, cada login pede o código de 6 dígitos.',
      confirmLabel: 'Ligar',
    })
    if (ok) change.mutate(true)
  }
  const switchOff = async () => {
    const ok = await confirmAction({
      title: 'Desligar o segundo fator?',
      body: 'A conta fica protegida só pela palavra-passe. Se não entrou com o código há menos de 5 minutos, pedimos que entre de novo. No fim, as sessões são terminadas.',
      confirmLabel: 'Desligar',
      danger: true,
    })
    if (ok) change.mutate(false)
  }
  const revokeAll = async () => {
    const ok = await confirmAction({
      title: 'Terminar todas as sessões?',
      body: 'Sai da Via Media em todos os aparelhos, incluindo este. Vai ter de entrar de novo.',
      confirmLabel: 'Terminar sessões',
      danger: true,
    })
    if (ok) revoke.mutate(undefined)
  }
  return { mfa, change, revoke, switchOn, switchOff, revokeAll }
}

/** Estado e ações de PreferencesCard: só as novas campanhas e o marketing se desligam. */
export function usePreferencesCard() {
  const qc = useQueryClient()
  const prefs = useQuery({ queryKey: qk.notificationPreferences, queryFn: endpoints.notificationPreferences })
  const change = useAction(
    ({ topic, enabled }: { topic: NotificationTopic; enabled: boolean }) =>
      endpoints.changeNotificationPreferences(preferencesWith(prefs.data ?? [], topic, enabled)),
    { success: 'Preferências guardadas', onSuccess: (list) => qc.setQueryData(qk.notificationPreferences, list) },
  )
  return { prefs, change }
}

/** Estado e ações de PrivacyCard: exportar os dados e encerrar a conta. */
export function usePrivacyCard() {
  const logout = useLogout()
  const exportData = useAction(() => endpoints.exportMyData(), { success: (name) => `Ficheiro descarregado: ${name}` })
  const close = useAction(() => endpoints.closeAccount(), { onSuccess: () => void logout('conta-encerrada') })
  const requestClose = async () => {
    const ok = await confirmAction({
      title: 'Encerrar a conta?',
      body: 'Deixa de ter acesso e os dados pessoais são apagados. Os dados fiscais (NIF e pagamentos) ficam guardados 10 anos, como a lei exige. Não é possível voltar atrás.',
      confirmLabel: 'Encerrar a conta',
      danger: true,
    })
    if (ok) close.mutate(undefined)
  }
  return { exportData, close, requestClose }
}
